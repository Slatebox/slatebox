// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The switch for the rules about connected tools that can spend or move money (server/money.mjs):
// settings.connectors.askBeforeSpending, off unless it is true.
// Off: every tool and every call is treated as before the rules existed. Nothing is judged, nothing is turned off at
// the start, no card is private, and no page speaks of them.
// The server tells the page with settings.public.askBeforeSpending, only when it is on (server/meteor.js), so the page
// is sent exactly what it was sent before while it is off.

/** Whether this server asks its person before a connected tool spends or moves money (the page and the server alike). */
export const asksBeforeSpending = () => {
  const settings = globalThis.Meteor?.settings
  return settings?.connectors?.askBeforeSpending === true || settings?.public?.askBeforeSpending === true
}
