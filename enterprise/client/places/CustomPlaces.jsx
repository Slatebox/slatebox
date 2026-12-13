// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A custom agent's suggested places, confirmed by its person (custom-places.mjs), on both surfaces:
//   ChatPlaceSuggestions  Ask Slatebox (conversational parity): a confirm card for each custom agent with places still
//                         to answer, under the chat's waiting cards (slot chat.pendingPlaces)
//   IntegrationPlaces     the Integrations page, inside a custom agent's controls: the same card, plus what it shows
//                         in (Remove) and what was answered Not now (Show here)
// Both call the same registry actions (places.suggested, places.keepSuggested, places.notNowSuggested). A Keep or a
// Not now tells every place on this page to read its rows again (PLACES_CHANGED).
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import PlaceSuggestionsCard from './PlaceSuggestionsCard'
import { placesApi } from './places-api'
import { useAtomValue } from 'jotai'
import { removedIntegrationsAtom, rosterExtrasAtom } from '/imports/ui/components/agentPresenceAtoms.mjs'
import { placeCardsShown, rosterGained } from '../../common/custom-places.mjs'
import { forgetRemovedAgentCards, removedAgentCards } from '/imports/ui/components/presence/removedAgentCards.mjs'

const errorText = (e) => e?.reason || e?.message || 'That did not work. Try again.'
// PlaceEntries' PLACES_CHANGED (named here, not imported: PlaceEntries imports the chat's cards).
const changed = () => window.dispatchEvent(new Event('sb-places-changed'))

/** What Keep says once done: where it shows now. */
export function keptNote(server, keys) {
  const where = (server?.suggestions || []).filter((s) => keys.includes(s.key)).map((s) => s.where)
  if (!where.length) return ''
  return `Kept. ${server.name} shows in ${where.length === 1 ? where[0] : `${where.slice(0, -1).join(', ')} and ${where.at(-1)}`} on slates where you invite it.`
}

function useSuggested(args) {
  const [servers, setServers] = useState([])
  const key = JSON.stringify(args)
  const read = useCallback(() => {
    if (!Meteor.userId()) return Promise.resolve([])
    return placesApi.suggested(args).then((answer) => {
      const list = Array.isArray(answer?.servers) ? answer.servers : []
      setServers(list)
      return list
    }).catch(() => [])
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { read() }, [read])
  return [servers, setServers, read]
}

function OneServer({ server, settings, onDone }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const act = (run, done) => {
    setBusy(true)
    return run().then((answer) => { setNote(done(answer)); changed(); onDone?.(answer) })
      .catch((e) => setNote(errorText(e)))
      .finally(() => setBusy(false))
  }
  const id = server.integrationId
  return (
    <PlaceSuggestionsCard server={server} busy={busy} settings={settings} note={note}
      onKeep={(keys) => act(() => placesApi.keepSuggested({ integrationId: id, keys }), () => keptNote(server, keys))}
      onNotNow={() => act(() => placesApi.notNowSuggested({ integrationId: id }), () => (settings ? 'Not now. You can show these here any time.' : `Not now. You can change this on ${server.name}'s Integrations page.`))}
      onRemove={(key) => act(() => placesApi.notNowSuggested({ integrationId: id, keys: [key] }), () => 'Removed.')}
      onKeepAgain={(key) => act(() => placesApi.keepSuggested({ integrationId: id, keys: [key], rest: 'leave' }), () => keptNote(server, [key]))} />
  )
}

/** Ask Slatebox: a confirm card per custom agent with places still to answer. Draws nothing otherwise. */
export function ChatPlaceSuggestions() {
  const [all, setServers, readSuggested] = useSuggested({ pending: true })
  const [notes, setNotes] = useState([])
  // An agent removed from the slate: its card goes with it (placeCardsShown), on this page and after a reload (kept in
  // this browser for this person, removedAgentCards); invited again, it is back and forgotten.
  const removedHere = useAtomValue(removedIntegrationsAtom)
  const roster = useAtomValue(rosterExtrasAtom)
  const userId = Meteor.userId()
  const onRoster = (Array.isArray(roster) ? roster : []).map((entry) => entry?.integrationId).filter(Boolean)
  useEffect(() => { forgetRemovedAgentCards(userId, onRoster) }, [userId, onRoster.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  // An agent invited after this chat opened: its card is read again now, not after a reload.
  const rosterSeen = useRef(null)
  useEffect(() => {
    if (rosterGained(rosterSeen.current, onRoster)) readSuggested()
    rosterSeen.current = onRoster
  }, [onRoster.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const removed = [...removedHere, ...removedAgentCards(userId)]
  const servers = placeCardsShown(all, removed, roster)
  if (!servers.length && !notes.length) return null
  return (
    <Box data-chat-card="placeSuggestions" sx={{ display: 'grid', gap: 1, my: 1, minWidth: 0 }}>
      {servers.map((server) => (
        <OneServer key={server.integrationId} server={server}
          onDone={(answer) => {
            // Answered: the card leaves the chat, and what was done stays as one line.
            if (!(answer?.suggestions || []).some((s) => s.state === 'pending')) {
              setServers((was) => was.filter((s) => s.integrationId !== server.integrationId))
              const kept = Array.isArray(answer?.kept) ? answer.kept : []
              setNotes((was) => [...was, kept.length ? keptNote(server, kept) : `Not now: ${server.name} stays out of your menus. Change it on the Integrations page.`])
            }
          }} />
      ))}
      {notes.map((text) => <Box key={text} role="status" sx={{ typography: 'body2' }} data-place-suggestions-done="">{text}</Box>)}
    </Box>
  )
}

/** The Integrations page: one custom agent's places (the confirm card, what it shows in, what was answered Not now). */
export function IntegrationPlaces({ integrationId }) {
  const [servers, , read] = useSuggested({ integrationId })
  const server = servers[0]
  if (!server) return null
  return (
    <Box sx={{ mt: 1.25 }} data-integration-places={integrationId}>
      <OneServer key={server.integrationId} server={server} settings onDone={() => read()} />
    </Box>
  )
}
