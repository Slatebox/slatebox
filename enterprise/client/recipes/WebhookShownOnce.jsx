// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A recipe that runs from its webhook, just turned on: its signed address and secret, shown once
// (recipes.hooks.add answers the secret only then), with copy-ready ways to post to it. Used by the
// install sheet (a library recipe) and the recipe card (a recipe built from words).
import React from 'react'
import { useReleaseHold } from '/imports/api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'

/** The copy-ready ways to post to a recipe's webhook: curl, n8n, Zapier and Make (each signs with the secret). */
export function hookSnippets(url, secret) {
  const sign = 'Slatebox-Signature: t=<unix seconds>,v1=<HMAC-SHA256 of "<t>.<body>" with the secret>'
  return [
    { id: 'curl', label: 'curl', text: `BODY='{"data":{"format":"board","board":{"component":"incident-review","lanes":[{"key":"open","label":"Open"}],"cards":[{"key":"alert-1","label":"Disk full on db-1","lane":"open"}]}}}'\nT=$(date +%s)\nSIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac '${secret}' | cut -d' ' -f2)\ncurl -X POST '${url}' -H 'Content-Type: application/json' -H "Slatebox-Signature: t=$T,v1=$SIG" -d "$BODY"` },
    { id: 'n8n', label: 'n8n', text: `HTTP Request node: POST ${url}, JSON body { "data": { ... } }. Add a Crypto node before it (HMAC, SHA256, secret ${secret}) over "<timestamp>.<body>" and send the header ${sign}.` },
    { id: 'zapier', label: 'Zapier', text: `Webhooks by Zapier, Custom Request: POST ${url}, data { "data": { ... } }. Sign it in a Code by Zapier step with the secret ${secret} and send the header ${sign}.` },
    { id: 'make', label: 'Make', text: `HTTP module, Make a request: POST ${url}, body { "data": { ... } }. Sign it with the secret ${secret} (sha256 HMAC of "<timestamp>.<body>") and send the header ${sign}.` },
  ]
}

/** The address a hook answers, absolute. */
export const hookUrl = (hook) => (hook ? `${String(Meteor.absoluteUrl()).replace(/\/$/, '')}${hook.url || hook.hook?.url || ''}` : '')

export default function WebhookShownOnce({ hook }) {
  useReleaseHold(hook?.secret)
  if (!hook?.secret) return null
  const url = hookUrl(hook)
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-hook="">
      <Typography fontWeight={650}>Its webhook (the secret is shown once)</Typography>
      <TextField label="Address" value={url} slotProps={{ htmlInput: { readOnly: true } }} />
      <TextField label="Secret" value={hook.secret} slotProps={{ htmlInput: { readOnly: true, spellCheck: false } }} />
      {hookSnippets(url, hook.secret).map((s) => <TextField key={s.id} label={s.label} value={s.text} multiline minRows={2} slotProps={{ htmlInput: { readOnly: true, spellCheck: false, style: { fontFamily: 'monospace', fontSize: 12 } } }} />)}
    </Box>
  )
}
