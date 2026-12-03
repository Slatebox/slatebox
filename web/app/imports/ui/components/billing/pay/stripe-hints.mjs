// The processor's two origins, hinted ahead of a payment: its script (js.stripe.com) and the session
// read the Payment Element makes (api.stripe.com). Plain DOM, no SDK, so the app's root can add them
// the moment someone may pay (PaySheetHost.jsx warmPayments), and never on a page nobody pays on.
export const STRIPE_ORIGINS = Object.freeze(['https://js.stripe.com', 'https://api.stripe.com'])

/** Adds <link rel="preconnect"> for each origin, once per page. → how many were added. */
export function preconnectStripe(doc = globalThis.document) {
  if (!doc?.head) return 0
  const missing = STRIPE_ORIGINS.filter(href => !doc.head.querySelector(`link[rel="preconnect"][href="${href}"]`))
  missing.forEach(href => {
    const link = doc.createElement('link')
    link.rel = 'preconnect'
    link.href = href
    link.crossOrigin = 'anonymous'
    link.setAttribute('data-pay-preconnect', '')
    doc.head.appendChild(link)
  })
  return missing.length
}
