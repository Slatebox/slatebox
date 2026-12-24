import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import { loadStripe } from '@stripe/stripe-js/pure'
import { CheckoutElementsProvider, ExpressCheckoutElement, PaymentElement, useCheckoutElements } from '@stripe/react-stripe-js/checkout'
import { payFonts, stripeAppearance } from './appearance.mjs'
import { FieldSkeleton, Fine, OrLine, PayAlert, PayButton, SheetBody, SheetFooter, Totals } from './SheetParts'
import { COPY, FIELDS } from './sheet-machine.mjs'

// The only file that imports the payment SDK (design §2.1). It holds the Checkout session provider
// (ui_mode 'elements'), the wallet buttons, the Payment Element, the totals the processor computed
// for our server's session, and the Pay button, enabled only when the session can be confirmed.
// The sheet's state machine (sheet-machine.mjs) decides what happens with each answer.

let stripeOnce = null
// js.stripe.com is fetched once per page (the pure entry adds no script tag on import): when the sheet
// opens, or just before, when the account menu or /pro warms the payment path (PaySheetHost.jsx
// warmPayments, which imports this file on its own so the SDK loads while the server makes the
// session). A failed fetch is forgotten, so the next open tries again.
export const stripeFor = publishableKey => {
  if (!stripeOnce) {
    stripeOnce = loadStripe(publishableKey)
    stripeOnce.catch(() => { stripeOnce = null })
  }
  return stripeOnce
}

/**
 * The bank's own confirmation (3DS) of a Pro payment that waits for the person: a switch to yearly
 * or a past-due payment on a new card (Your Pro, manage-view.mjs runBankStep). The secret is the
 * invoice's confirmation secret from pro.actionSecret. → { paymentIntent } | { error }
 */
export async function confirmWithBank(publishableKey, clientSecret) {
  const stripe = await stripeFor(publishableKey)
  if (!stripe) return { error: { message: 'Payments are not available just now.' } }
  return stripe.handleNextAction({ clientSecret })
}

const formatted = amount => amount?.amount || null

function CheckoutBody({ mode, before = null, lines, payLabel, fine = null, confirming, error = null, onPay, onResult, onThrew, onExpired, onTouched = null, announce, phone }) {
  const state = useCheckoutElements()
  const [wallets, setWallets] = useState(false)
  const [fieldReady, setFieldReady] = useState(false)
  const alertRef = useRef(null)
  const checkout = state.type === 'success' ? state.checkout : null
  const total = formatted(checkout?.total?.total)
  const expired = state.type === 'error' ? /expired/i.test(state.error?.message || '') : checkout?.status?.type === 'expired'

  // an expired session is made again (the machine allows one silent renewal)
  useEffect(() => { if (expired) onExpired() }, [expired])

  // A theme change while the sheet is open reaches the fields through the provider's options
  // (CheckoutElementsProvider calls changeAppearance when elementsOptions.appearance changes). Never
  // here as well: that re-styled the brand-new Payment Element, with Link's sign-in starting in it,
  // on every open (pay-sheet-mount.test.mjs).

  // a total that changes (tax once an address is in) is announced, politely
  const lastTotal = useRef(null)
  useEffect(() => {
    if (!total) return
    if (lastTotal.current && lastTotal.current !== total) announce(`Total is now ${total}`)
    lastTotal.current = total
  }, [total])

  // a decline: the alert is read out, and focus goes back to the card field
  useEffect(() => {
    if (!error || !checkout) return
    const field = checkout.getPaymentElement?.()
    if (field?.focus) field.focus()
    else alertRef.current?.focus()
  }, [error])

  const confirm = async extra => {
    onPay()
    try {
      // a wrong field is found before anything is sent, so it is never taken for a payment without an answer
      if (!extra.expressCheckoutConfirmEvent && checkout.validateElements) {
        const checked = await checkout.validateElements().catch(() => null)
        if (checked?.type === 'error') { onResult({ type: 'error', error: { ...checked.error, code: FIELDS } }, {}); return }
      }
      // whether the wallet buttons were on screen: a decline offers them only then
      onResult(await checkout.confirm({ redirect: 'if_required', ...extra }), { wallets: mode === 'payment' && wallets })
    } catch (err) {
      onThrew(err)
    }
  }

  const rows = lines(checkout)
  const loading = !checkout
  return (
    <>
      <SheetBody>
        {before}
        <Box sx={theme => ({ borderTop: `1px solid ${theme.palette.divider}`, pt: 2 })} data-pay-fields="">
          {mode === 'payment' && checkout && (
            <Box sx={{ display: wallets ? 'block' : 'none' }}>
              <ExpressCheckoutElement
                options={{ buttonHeight: 48, layout: { maxColumns: 1, maxRows: 3, overflow: 'auto' } }}
                onReady={e => setWallets(Boolean(e?.availablePaymentMethods && Object.values(e.availablePaymentMethods).some(Boolean)))}
                onConfirm={ev => confirm({ expressCheckoutConfirmEvent: ev })}
              />
              <OrLine>or pay by card</OrLine>
            </Box>
          )}
          {error && <PayAlert alertRef={alertRef}>{error.message}</PayAlert>}
          {!fieldReady && <Box sx={{ mx: 0, mt: -2 }}><FieldSkeleton /></Box>}
          {checkout && (
            <Box sx={{ display: fieldReady ? 'block' : 'none', minHeight: 44 }}>
              <PaymentElement options={{ layout: phone ? 'accordion' : 'tabs', readOnly: confirming }} onReady={() => setFieldReady(true)} onChange={e => { if (e && e.empty === false && onTouched) onTouched() }} />
            </Box>
          )}
          {state.type === 'error' && !expired && <PayAlert>Payment is not available just now. Close this and try again.</PayAlert>}
        </Box>
        {rows && <Totals rows={rows.rows} today={rows.today === undefined ? total : rows.today} loading={loading} />}
      </SheetBody>
      <SheetFooter>
        <PayButton label={payLabel(checkout)} busy={confirming} busyLabel={mode === 'setup' ? 'Saving…' : 'Paying…'} disabled={!checkout?.canConfirm} onClick={() => confirm({})} />
        {fine && <Fine>{fine}</Fine>}
      </SheetFooter>
    </>
  )
}

/**
 * clientSecret: the session's (null while it is being made: skeletons, Pay disabled).
 * retry: the session could not be made (plain words, our own figures in retryRows, Try again → onRetry);
 * retrying: it is being made again after that tap (the spinner stays on the button).
 * lines(checkout|null) → { rows: [{ label, value, muted }], today? } | null.
 * payLabel(checkout|null) → the button's words (with the amount).
 */
export default function StripeCheckout({ publishableKey, clientSecret = null, retry = false, retrying = false, onRetry = null, retryRows = null, ...rest }) {
  const theme = useTheme()
  const appearance = useMemo(() => stripeAppearance({ mode: theme.palette.mode, palette: theme.palette }), [theme.palette.mode])
  if (!clientSecret && (retry || retrying)) {
    return (
      <>
        <SheetBody>
          {rest.before}
          {retry && rest.error && <PayAlert>{rest.error.message}</PayAlert>}
          {retrying && <FieldSkeleton />}
          {retryRows && <Totals rows={retryRows} />}
        </SheetBody>
        <SheetFooter>
          <PayButton label={COPY.retry} busy={retrying} busyLabel={COPY.retrying} onClick={() => onRetry?.()} />
          {rest.fine && <Fine>{rest.fine}</Fine>}
        </SheetFooter>
      </>
    )
  }
  if (!clientSecret) {
    const rows = rest.lines(null)
    return (
      <>
        <SheetBody>
          {rest.before}
          <FieldSkeleton />
          {rows && <Totals rows={rows.rows} today={rows.today ?? null} loading />}
        </SheetBody>
        <SheetFooter>
          <PayButton label={rest.payLabel(null)} disabled onClick={() => {}} />
          {rest.fine && <Fine>{rest.fine}</Fine>}
        </SheetFooter>
      </>
    )
  }
  return (
    <CheckoutElementsProvider
      key={clientSecret}
      stripe={stripeFor(publishableKey)}
      options={{ clientSecret, elementsOptions: { appearance, fonts: payFonts(window.location.origin) } }}
    >
      <CheckoutBody {...rest} />
    </CheckoutElementsProvider>
  )
}
