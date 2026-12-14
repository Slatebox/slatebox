// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One renderer for every agent place (fills each place.<id> slot the app leaves): the server's entries for
// that place on this slate (places.list), drawn as the host asks.
//   variant 'items': rows for the host's own menu (reported through onItems, the shape the Present menu's
//                    items have), and the entry's card beside the menu once one is picked.
//   variant 'card':  the Export dialog's Send to list (SaveToList), one row per tool, its ways in a menu.
//   variant 'suggest': Ask Slatebox's suggestions (ask.suggest: "Make a Gamma deck"), small buttons under a reply,
//                    each opening the entry's card beside it.
//   variant 'list':  a short list with a heading (PlaceList): Import a diagram's "From your connected tools"
//                    (import.from) and Library > Recipes' "For tools you connected" (library.recipe).
//   variant 'bar':   the note menu (note.menu): small buttons on the note's stylebar, only while notes are selected,
//                    each opening its card with the selection (it sends the selected notes only).
// What a click does is the entry's own data (placeClick): a catalog recipe opens its install wizard; an import that
// picks from a connected tool opens the host's picker (onImport, else Import a diagram focused on it); a custom
// agent's place its person kept (custom-places.mjs) opens Ask Slatebox replying to that agent.
// omit: entry ids the host already draws with its own component (Import a diagram's own pickers).
// The Present menu's renderer (on every slate a person edits) also opens a pending card an agent asked for
// when the slate is opened from its link (?place-pending=<cardId>, places.run's url): the same card, in a dialog.
// Every entry opens its card (PlaceCard) and waits for Approve, except the person's own one-click save to
// their own account (owner decision 1), which runs on the click and is audited on the server.
// No place with nothing in it draws anything (no empty card, no dead row).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import { conversationOpen, currentSlate, globalMessage, importDiagramDialog, openChatWithAtom } from '/imports/ui/jotai/atoms'
import { useNavigate } from '/imports/ui/router'
import { placeDrawer } from '/imports/ui/components/slate/placeDraw'
import { openExportWindow } from '/imports/api/client/exportWindow.mjs'
import IntegrationLogo from '../IntegrationLogo'
import PlaceCard from './PlaceCard'
import SaveToList from './SaveToList'
import PlaceList from './PlaceList'
import { placesApi } from './places-api'
import { clientArgs } from './place-clients'
import { connectHref, FORMAT_WORDS, listStep, noteMenuRows, pendingOf, placeClick, placeEntries, resultOfRun, resumeEntryOf, rowHint, rowLabel, saveToGroups, showHiddenLabel, unsetRow, withoutOwn, withoutResumeEntry } from './place-model.mjs'
import { PendingCard, usePending } from './ChatPendingPlaces'
import { PLACES } from '../../common/places.mjs'

export const PLACES_CHANGED = 'sb-places-changed'
const errorText = (e) => e?.reason || e?.message || 'That did not work. Try again.'

function usePlaceList(place, shareId) {
  const [list, setList] = useState({ entries: [], hidden: 0 })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const again = () => setTick((n) => n + 1)
    window.addEventListener(PLACES_CHANGED, again)
    // Back from connecting an agent in another tab: its entries show at once.
    window.addEventListener('focus', again)
    return () => {
      window.removeEventListener(PLACES_CHANGED, again)
      window.removeEventListener('focus', again)
    }
  }, [])
  const notReady = useRef(0)
  useEffect(() => { notReady.current = 0 }, [place, shareId])
  useEffect(() => {
    let live = true
    let again = null
    if (!shareId && !PLACES[place]?.slateless) { setList({ entries: [], hidden: 0 }); return undefined }
    // Connect rows the person hid are left out by the server (on every device); hidden says how many.
    placesApi.list({ shareId, place }).then((answer) => {
      if (!live) return
      // a new slate before its first save answers "not ready yet": keep what shows, ask again shortly
      const step = listStep(answer, notReady.current)
      if (answer?.notReady) notReady.current += 1
      else notReady.current = 0
      if (step.set) setList({ entries: placeEntries(step.set.entries, place), hidden: step.set.hidden })
      if (step.retryInMs != null) again = setTimeout(() => { if (live) setTick((n) => n + 1) }, step.retryInMs)
    })
    return () => { live = false; if (again) clearTimeout(again) }
  }, [place, shareId, tick])
  return list
}

// The person's own one-click save: the result opens in a tab opened inside the click (one opened after
// waiting is blocked as a pop-up), showing Slatebox's steps until the result is there.
function useOneClick({ shareId, context }) {
  const setMessage = useSetAtom(globalMessage)
  const say = (text, line2, severity = 'info') => setMessage({ visible: true, text, line2, severity, autoHide: 6000 })
  return async (entry, format) => {
    const picture = format === 'png' || format === 'pdf'
    const tab = openExportWindow({ title: `${entry.label}…`, steps: [picture ? 'Drawing the picture' : 'Getting the slate', 'Sending', 'Opening it'] })
    try {
      say(`${entry.label}…`)
      const extra = await clientArgs(entry, { ...context, format })
      tab?.step(1)
      // Its own action, into the person's own account (audited on the server): no card (owner decision 1).
      const result = resultOfRun(await placesApi.runAction(entry, { shareId, args: extra }))
      tab?.step(2)
      say(result?.say || 'Saved.', result?.link || undefined)
      if (result?.link) tab?.go(result.link)
      else tab?.close()
    } catch (e) {
      tab?.fail(errorText(e))
      say(errorText(e), undefined, 'error')
    }
  }
}

// Back from connecting an agent (a Connect row's way back): the slate opens into the card the person was
// heading for (?place-entry=<entryId>&place=<place>). The Present menu's renderer, there on every slate a
// person edits, opens it, whichever place the entry is in; the address then drops it (a reload does not).
function useResume({ shareId, host, entries, onOpen }) {
  const done = useRef(false)
  useEffect(() => {
    if (!host || done.current || !shareId) return
    const entryId = resumeEntryOf(window.location.search)
    if (!entryId) return
    const place = new URLSearchParams(window.location.search).get('place') || 'present.menu'
    done.current = true
    const forget = () => window.history.replaceState(window.history.state, '', withoutResumeEntry(withoutPlace(window.location.href)))
    const fromHere = entries.find((entry) => entry.id === entryId)
    const found = fromHere ? Promise.resolve(fromHere) : placesApi.list({ shareId, place }).then(({ entries: list }) => placeEntries(list, place).find((entry) => entry.id === entryId))
    found.then((entry) => {
      forget()
      // still not connected (the person came back without finishing): its row is where it was
      if (entry && entry.state !== 'connect' && !unsetRow(entry)) onOpen(entry)
    }).catch(forget)
  }, [host, shareId, entries]) // eslint-disable-line react-hooks/exhaustive-deps
}
// A pending card's link (?place-pending=<cardId>): its card opens on the slate, once; the address then drops it.
function usePendingLink({ shareId, host }) {
  const [cardId] = useState(() => (host && typeof window !== 'undefined' ? pendingOf(window.location.search) : null))
  const [pending] = usePending(cardId ? shareId : null)
  const [done, setDone] = useState(false)
  const item = cardId && !done ? pending.find((p) => p.cardId === cardId) || null : null
  useEffect(() => {
    if (!cardId) return
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('place-pending')
      window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + (url.hash || ''))
    } catch { /* the address stays as it was */ }
  }, [cardId])
  return item ? <PendingCard item={item} shareId={shareId} inline={false} onClose={() => setDone(true)} /> : null
}
function withoutPlace(href) {
  try {
    const url = new URL(href)
    url.searchParams.delete('place')
    return url.pathname + (url.search || '') + (url.hash || '')
  } catch {
    return href
  }
}

export default function PlaceEntries({ place, variant = 'items', shareId, selection = [], onItems, draw, omit = [], onImport }) {
  const listed = usePlaceList(place, shareId)
  const { hidden } = listed
  const omitKey = Array.isArray(omit) ? omit.join(',') : ''
  const entries = useMemo(() => withoutOwn(listed.entries, omit), [listed.entries, omitKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const navigate = useNavigate()
  const openImport = useSetAtom(importDiagramDialog)
  const [open, setOpen] = useState(null) // { entry, anchorEl }
  const slate = useAtomValue(currentSlate)
  // The host's own drawing (the Export dialog's), else the slate drawn on this page (the Present menu).
  const context = useMemo(() => ({ draw: draw || placeDrawer({ slate: () => window.slate, shareId, title: slate?.options?.name || 'Slate' }) }), [draw, shareId, slate?.options?.name])
  const oneClick = useOneClick({ shareId, context })
  const reported = useRef('')

  const setMessage = useSetAtom(globalMessage)
  const setChatOpen = useSetAtom(conversationOpen)
  const setChatWith = useSetAtom(openChatWithAtom)
  const pick = (entry, anchorEl, format) => {
    const click = placeClick(entry)
    // A custom agent's place its person kept: Ask Slatebox, replying to that agent (as its chip's Ask in chat).
    if (click === 'ask') {
      setChatOpen(true)
      return setChatWith({ agentId: entry.agentId, nonce: Date.now() })
    }
    // Not set up on this server (Canva with no integration entered): say so, and go nowhere.
    if (click === 'unset') return setMessage({ visible: true, severity: 'info', autoHide: 8000, text: `${rowHint(entry)}.`, line2: 'An admin sets it up in Admin › AI control › Integration apps.' })
    if (click === 'connect') return connect(entry)
    // A catalog recipe: its install wizard (connect inline, pick, preview, turn on). Nothing runs from the row.
    if (click === 'install') return navigate(entry.href)
    // An import that picks from a connected tool: the host's picker, else Import a diagram opened on it.
    if (click === 'import') return onImport ? onImport(entry) : openImport({ source: entry.id })
    if (click === 'oneClick') return oneClick(entry, format ?? entry.formats[0])
    setOpen({ entry, anchorEl })
  }
  // A Connect row: that agent's page on Integrations, in a new tab (this slate stays open). Once it is
  // connected there, that tab comes back to this slate, straight into the entry's card (the way back is
  // a short-lived token bound to this person, slate and entry). The tab opens inside the click with the
  // app's own steps page (a tab opened after waiting is blocked as a pop-up), then goes on.
  async function connect(entry) {
    // Library > Recipes is not on a slate: no place to keep, Integrations only.
    const tab = openExportWindow({ title: rowLabel(entry), steps: shareId ? ['Keeping your place on this slate', 'Opening Integrations'] : ['Opening Integrations'] })
    let href
    try {
      if (!shareId) throw new Error('no slate')
      const back = await placesApi.resumeStart({ shareId, entryId: entry.id })
      href = connectHref(entry, back?.token)
    } catch {
      // no way back (the server refused it): Integrations still connects it, and its entries show here
      href = connectHref(entry)
    }
    // Integrations is a page of this app: same origin, http on a local or self-hosted server too.
    if (tab) {
      tab.goHere(href, { failed: 'Integrations could not be opened in this tab.', hint: 'Close this tab and choose Connect again. Your slate is unchanged.' })
      return
    }
    // The browser blocked the new tab: this slate stays open, and the message carries the way to Integrations
    // (a click on it is the person's own, so the browser lets that tab open).
    setMessage({ visible: true, severity: 'info', autoHide: 15000, text: `Your browser blocked the new tab for ${rowLabel(entry)}.`,
      action: { label: 'Open Integrations', run: () => { window.open(href, '_blank', 'noopener') } } })
  }
  const changed = () => window.dispatchEvent(new Event(PLACES_CHANGED))
  // Hide: gone from this person's menus on every device; Undo right away, or Show hidden later.
  async function hide(entry) {
    try {
      await placesApi.hide(entry.id)
      changed()
      setMessage({ visible: true, text: `${rowLabel(entry)} is hidden from your menus.`, severity: 'info', autoHide: 8000,
        action: { label: 'Undo', run: () => placesApi.restore({ entryId: entry.id }).then(changed).catch(() => {}) } })
    } catch (e) {
      setMessage({ visible: true, text: errorText(e), severity: 'error', autoHide: 6000 })
    }
  }
  const showHidden = () => placesApi.restore({ place }).then(changed).catch((e) => setMessage({ visible: true, text: errorText(e), severity: 'error', autoHide: 6000 }))
  useResume({ shareId, host: variant === 'items' && place === 'present.menu', entries, onOpen: (entry) => setOpen({ entry, anchorEl: null }) })
  const pendingCard = usePendingLink({ shareId, host: variant === 'items' && place === 'present.menu' })

  // The host's menu rows, reported only when they change.
  useEffect(() => {
    if (variant !== 'items' || !onItems) return
    const key = `${entries.map((e) => `${e.id}:${e.state}:${rowLabel(e)}:${rowHint(e)}`).join('|')}#${hidden}`
    if (key === reported.current) return
    reported.current = key
    onItems(entries.map((entry) => ({
      key: `place-${entry.id}`,
      label: rowLabel(entry),
      hint: rowHint(entry) || undefined,
      icon: <Box component="span" sx={{ display: 'inline-flex' }}><IntegrationLogo card={entry.icon} decorative size={22} mark={14} radius="6px" fallback={<Box component="span" sx={{ width: 22, height: 22, borderRadius: '6px', bgcolor: 'action.selected' }} />} /></Box>,
      group: 'agent',
      run: (anchorEl) => pick(entry, anchorEl),
      ...((entry.state === 'connect' || unsetRow(entry)) && { dismiss: () => hide(entry), dismissLabel: `Hide ${rowLabel(entry)}` }),
    })).concat(hidden > 0 ? [{
      // the Connect rows the person hid here, back again
      key: `place-hidden-${place}`,
      label: showHiddenLabel(hidden),
      icon: <VisibilityOutlined fontSize="small" sx={{ color: 'text.secondary' }} />,
      group: 'agent',
      run: () => showHidden(),
    }] : []))
  }, [variant, entries, hidden]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (variant === 'items') onItems?.([]) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const card = open && (
    <PlaceCard key={open.entry.id} entry={open.entry} shareId={shareId} anchorEl={open.anchorEl} selection={selection} context={context}
      onClose={() => setOpen(null)} />
  )
  if (variant === 'items') return (card || pendingCard) ? <>{card}{pendingCard}</> : null
  if (variant === 'suggest') {
    // Ask Slatebox's suggestions: only what can run (no Connect rows under a reply), each opening its card beside it.
    const ready = entries.filter((entry) => entry.state !== 'connect' && !unsetRow(entry))
    if (!ready.length) return card || null
    return (
      <>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center', mt: 0.5 }} data-place-suggest={place} role="group" aria-label="Suggestions from your connected tools">
          <Typography variant="caption" sx={{
            color: "text.secondary"
          }}>You could also</Typography>
          {ready.map((entry) => (
            <Button key={entry.id} size="small" variant="outlined" color="secondary" data-place-row={entry.id} onClick={(e) => pick(entry, e.currentTarget)}
              startIcon={<IntegrationLogo card={entry.icon} decorative size={18} mark={12} radius="5px" />} sx={{ textTransform: 'none' }}>{rowLabel(entry)}</Button>
          ))}
        </Box>
        {card}
      </>
    );
  }
  if (variant === 'bar') {
    // The note menu: what can run on the notes selected now; nothing with nothing selected, never a Connect row.
    const rows = noteMenuRows(entries, selection)
    if (!rows.length) return card || null
    return (
      <>
        <Box component="span" role="group" aria-label="With a connected tool" data-place-bar={place} sx={{ display: 'inline-flex', gap: 0.25, alignItems: 'center' }}>
          {rows.map((entry) => (
            <Tooltip key={entry.id} title={rowHint(entry) ? `${rowLabel(entry)}: ${rowHint(entry)}` : rowLabel(entry)}>
              <Button size="small" color="inherit" data-place-row={entry.id} data-place-state={entry.state} aria-label={rowLabel(entry)}
                onClick={(e) => pick(entry, e.currentTarget)} sx={{ minWidth: 0, px: 0.75, textTransform: 'none' }}
                startIcon={<IntegrationLogo card={entry.icon} decorative size={18} mark={12} radius="5px" />}>
                <Box component="span" sx={{ maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rowLabel(entry)}</Box>
              </Button>
            </Tooltip>
          ))}
        </Box>
        {card}
      </>
    )
  }
  if (variant === 'list') {
    return (
      <>
        <PlaceList place={place} entries={entries} hidden={hidden} onPick={pick} onHide={hide} onShowHidden={showHidden} />
        {card}
      </>
    )
  }
  if (!entries.length && !hidden) return card || null
  const groups = saveToGroups(entries)

  return (
    <>
      <SaveToList place={place} groups={groups.groups} connects={groups.connects} hidden={hidden}
        onPick={pick} onHide={hide} onShowHidden={showHidden} />
      {card}
    </>
  )
}
