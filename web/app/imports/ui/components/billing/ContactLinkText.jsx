import React from 'react'
import Link from '@mui/material/Link'
import { BILLING_CONTACT_URL } from '../../../api/common/contact.mjs'

// A billing or metering message as text, with the way to the billing contact form as a link that opens in a new tab.
// Messages carry the form's address as plain text, since an agent or an email shows them too ("Write to us at https://…");
// a page never prints the address: the link says "Contact us about it", as Credits does.
const ASKS = /(write to us at )$/i
export default function ContactLinkText({ text }) {
  const parts = String(text ?? '').split(BILLING_CONTACT_URL)
  return parts.map((part, i) => {
    if (i === parts.length - 1) return <React.Fragment key={i}>{part}</React.Fragment>
    const asks = part.match(ASKS)?.[0]
    const words = !asks ? 'our contact form' : `${asks[0] === 'W' ? 'C' : 'c'}ontact us about it`
    return (
      <React.Fragment key={i}>
        {asks ? part.slice(0, -asks.length) : part}
        <Link href={BILLING_CONTACT_URL} target="_blank" rel="noopener noreferrer">{words}</Link>
      </React.Fragment>
    )
  })
}
