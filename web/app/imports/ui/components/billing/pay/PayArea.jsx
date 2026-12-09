import React from 'react'
import StripeCheckout from './StripeCheckout'
import { Fine, PayAlert, PayButton, SheetBody, SheetFooter, Totals } from './SheetParts'

// The lower half of a paying pane: in the app (the Payment Element in StripeCheckout.jsx), or, where
// in-app payments are off (public.stripe.inApp false, no publishable key, self-host, the dev mock),
// the same choice and totals with a Pay button that goes to the hosted page (today's redirect).
// Before an account (a guest: account-first.mjs), the same choice and our own figures, and the account step where Pay
// would be: no payment session and no payment fields until they are signed in.
export default function PayArea({ state, pay, before = null, lines, payLabel, hostedLabel, hostedRows = null, fine = null, mode = 'payment' }) {
  const confirming = state.stage === 'confirming'
  if (state.stage === 'account') {
    return (
      <>
        <SheetBody>
          {before}
          {hostedRows && <Totals rows={hostedRows} />}
        </SheetBody>
        <SheetFooter>{pay.account}</SheetFooter>
      </>
    )
  }
  if (state.hosted || state.session?.ui === 'hosted') {
    return (
      <>
        <SheetBody>
          {before}
          {state.error && <PayAlert>{state.error.message}</PayAlert>}
          {hostedRows && <Totals rows={hostedRows} />}
        </SheetBody>
        <SheetFooter>
          <PayButton label={hostedLabel} busy={confirming} busyLabel="Opening the payment page…" onClick={pay.onHostedPay} />
          {fine && <Fine>{fine}</Fine>}
        </SheetFooter>
      </>
    )
  }
  return (
    <StripeCheckout
      mode={mode}
      publishableKey={pay.publishableKey}
      clientSecret={['preparing', 'retry'].includes(state.stage) ? null : state.session?.clientSecret || null}
      retry={state.stage === 'retry'}
      retrying={state.stage === 'preparing' && state.retrying}
      onRetry={pay.onRetry}
      retryRows={hostedRows}
      before={before}
      lines={lines}
      payLabel={payLabel}
      fine={fine}
      confirming={confirming}
      error={state.error}
      onPay={pay.onPay}
      onResult={pay.onResult}
      onThrew={pay.onThrew}
      onExpired={pay.onExpired}
      onTouched={pay.onTouched}
      announce={pay.announce}
      phone={pay.phone}
    />
  )
}
