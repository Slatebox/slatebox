// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The confirm card for a custom agent's suggested places (custom-places.mjs): a small card listing the places its
// tools fit ("Present menu", "Export > Save to"), each ticked, with Keep and Not now. Nothing binds until Keep.
// Prop-driven (no Meteor, no model import: its words come with the server's answer), so Ask Slatebox (CustomPlaces.jsx ChatPlaceSuggestions), the Integrations page
// (IntegrationPlaces) and the browser test draw the same card.
//   server   one places.suggested server: { integrationId, name, title, about, how, suggestions: [{ key, where, toolTitle, state }] }
//            (title, about and how are custom-places.mjs confirmWords, said by the server for what is pending now)
//   onKeep(keys), onNotNow(), onRemove(key), onKeepAgain(key): the wrapper's calls; busy disables the buttons
//   settings true (the Integrations page): also lists the kept places (Remove) and the ones answered Not now (Keep)
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'

// Keep's words for how many are ticked (the server's confirmWords says the rest: title, about, how).
export const keepLabel = (count, of) => (count === 0 ? 'Keep' : count === of ? (of === 1 ? 'Keep' : 'Keep all') : `Keep ${count}`)

const listSx = { display: 'grid', gap: 0.25, m: 0, p: 0, listStyle: 'none' }
const rowText = { overflowWrap: 'anywhere', minWidth: 0 }

function Line({ s, action }) {
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 40, flexWrap: 'wrap' }} data-place-suggestion={s.key} data-place-suggestion-state={s.state}>
      <Box sx={{ flex: '1 1 160px', ...rowText }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{s.where}</Typography>
        <Typography variant="caption" component="div" sx={{
          color: "text.secondary"
        }}>{s.toolTitle}</Typography>
      </Box>
      {action}
    </Box>
  );
}

export default function PlaceSuggestionsCard({ server, busy = false, settings = false, note = '', onKeep, onNotNow, onRemove, onKeepAgain }) {
  const all = Array.isArray(server?.suggestions) ? server.suggestions : []
  const pending = all.filter((s) => s.state === 'pending')
  const kept = all.filter((s) => s.state === 'kept')
  const declined = all.filter((s) => s.state === 'notNow')
  const pendingKey = pending.map((s) => s.key).join(',')
  // Every pending place starts ticked: Keep keeps exactly the ticked ones.
  const [ticked, setTicked] = useState(() => new Set(pending.map((s) => s.key)))
  useEffect(() => { setTicked(new Set(pending.map((s) => s.key))) }, [pendingKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const words = { title: server?.title || `Show ${server?.name || 'this agent'} in your menus?`, about: server?.about || '', how: server?.how || '' }
  if (!server || (!pending.length && !(settings && (kept.length || declined.length)))) return null
  const chosen = pending.filter((s) => ticked.has(s.key)).map((s) => s.key)
  const toggle = (key) => setTicked((was) => {
    const next = new Set(was)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })

  return (
    <Box component="section" aria-label={words.title} data-place-suggestions={server.integrationId}
      sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1, maxWidth: '100%', boxSizing: 'border-box', bgcolor: 'background.paper', ...rowText }}>
      {pending.length > 0 && (
        <>
          <Box>
            <Typography variant="body2" component="h3" sx={{ fontWeight: 700, m: 0, fontSize: 14 }}>{words.title}</Typography>
            {words.about && <Typography
              variant="caption"
              component="p"
              sx={{
                color: "text.secondary",
                m: 0
              }}>{words.about}</Typography>}
          </Box>
          <Box component="ul" sx={listSx}>
            {pending.map((s) => (
              <Box component="li" key={s.key} sx={{ minHeight: 40 }} data-place-suggestion={s.key} data-place-suggestion-state="pending">
                <FormControlLabel sx={{ m: 0, alignItems: 'flex-start', width: '100%' }}
                  control={<Checkbox size="small" checked={ticked.has(s.key)} onChange={() => toggle(s.key)} disabled={busy} sx={{ p: 0.75 }} slotProps={{
                    input: { 'data-place-suggestion-tick': s.key }
                  }} />}
                  label={(
                    <Box sx={{ pt: 0.5, ...rowText }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{s.where}</Typography>
                      <Typography variant="caption" component="div" sx={{
                        color: "text.secondary"
                      }}>{s.toolTitle}</Typography>
                    </Box>
                  )} />
              </Box>
            ))}
          </Box>
          {words.how && <Typography
            variant="caption"
            component="p"
            sx={{
              color: "text.secondary",
              m: 0
            }}>{words.how}</Typography>}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button size="small" variant="contained" disabled={busy || !chosen.length} data-place-suggestions-keep="" onClick={() => onKeep?.(chosen)} sx={{ minHeight: 36 }}>
              {keepLabel(chosen.length, pending.length)}
            </Button>
            <Button size="small" disabled={busy} data-place-suggestions-not-now="" onClick={() => onNotNow?.()} sx={{ minHeight: 36 }}>Not now</Button>
          </Box>
        </>
      )}
      {settings && kept.length > 0 && (
        <Box>
          <Typography variant="body2" component="h3" sx={{ fontWeight: 700, m: 0, fontSize: 14 }}>Shows in</Typography>
          <Box component="ul" sx={listSx} data-place-suggestions-kept="">
            {kept.map((s) => (
              <Line key={s.key} s={s} action={<Button size="small" disabled={busy} data-place-suggestion-remove={s.key} onClick={() => onRemove?.(s.key)} aria-label={`Remove from ${s.where}`}>Remove</Button>} />
            ))}
          </Box>
        </Box>
      )}
      {settings && declined.length > 0 && (
        <Box>
          <Typography variant="body2" component="h3" sx={{ fontWeight: 700, m: 0, fontSize: 14 }}>Not shown</Typography>
          <Box component="ul" sx={listSx} data-place-suggestions-declined="">
            {declined.map((s) => (
              <Line key={s.key} s={s} action={<Button size="small" disabled={busy} data-place-suggestion-keep-again={s.key} onClick={() => onKeepAgain?.(s.key)} aria-label={`Show in ${s.where}`}>Show here</Button>} />
            ))}
          </Box>
        </Box>
      )}
      {note && <Typography role="status" variant="body2" data-place-suggestions-note="">{note}</Typography>}
    </Box>
  );
}
