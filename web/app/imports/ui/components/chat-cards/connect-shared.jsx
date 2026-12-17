// What the Connect, Disconnect and Invite cards share: the vendor's link (integrations.connectLink:
// the same read an outside agent gets as get_connect_link), its logo and words, and the sign-in
// window. The window is the enterprise code's (slot chat.connectSignIn: enterprise/client/chat-connect.js,
// the same popup the Integrations page opens); where it is missing, the card offers the Integrations
// page link instead, so the person still connects with their own click.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import VendorLogo, { MonogramTile } from '../VendorLogo'
import { initialsOf } from '../../../api/common/vendor-logos.mjs'
import { enterpriseSlots } from '../../../api/client/enterprise-slots.mjs'
import { CARD } from '../../../api/common/card-tokens.mjs'

export const callAction = (actionId, args = {}) => Meteor.callAsync(actionId, args)

/** The words of a refusal, never a stack. */
export const sayError = (error) => {
  enterpriseSlots.lockIfRefused?.(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

/** The sign-in window runner, when the enterprise code is here: (plan) → { ok, code?, message? }. */
export function signInRunner() {
  const run = enterpriseSlots.get('chat.connectSignIn')
  return typeof run === 'function' ? run : null
}

/** The vendor's link, read when the card shows and again after a change. → [link, error, reload] */
export function useConnectLink(cardId, shareId) {
  const [link, setLink] = useState(null)
  const [error, setError] = useState('')
  const live = useRef(true)
  const load = async () => {
    setError('')
    try {
      const next = await callAction('integrations.connectLink', { cardId, ...(shareId && { shareId }) })
      if (live.current) setLink(next)
      // Google's window must open inside the click: its script is loaded ahead.
      if (next?.connect) signInRunner()?.prepare?.(next.connect)
      return next
    } catch (e) {
      if (live.current) setError(sayError(e))
      return null
    }
  }
  useEffect(() => {
    live.current = true
    load()
    return () => { live.current = false }
  }, [cardId, shareId])
  return [link, error, load]
}

/** The card's frame: logo, name and what it is for, then the card's own body. */
export function VendorCardFrame({ cardId, name, job, data, children }) {
  const title = name || cardId
  return (
    <Box component="section" aria-label={title} data-chat-card={data} data-chat-card-vendor={cardId}
      sx={{ mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', display: 'grid', gap: `${CARD.gap}px`, maxWidth: CARD.maxWidth }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <VendorLogo vendor={cardId} size={32} mark={18} radius="9px" decorative fallback={<MonogramTile title={title} initials={initialsOf(title)} size={32} radius="9px" decorative />} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" component="h3" sx={{ lineHeight: 1.2 }}>{title}</Typography>
          {job && <Typography variant="caption" color="text.secondary">{job}</Typography>}
        </Box>
      </Box>
      {children}
    </Box>
  )
}
