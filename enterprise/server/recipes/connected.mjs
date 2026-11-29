// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Whether the person's integration (Slack, Google, ...: a row in integrations) is one a recipe can
// run with now. A row that needs signing in again, or one paused because its tools changed, is
// not: the recipes catalog would skip the Connect step for it, and a recipe waiting on sign-in would
// offer Resume before the person signed in again (and pause again on its next run).
// meteor.js's catalog `connected` asks with this.
export const UNUSABLE_INTEGRATION_STATES = Object.freeze(['needs_sign_in', 'paused'])

/** The integrations query for the person's usable row of this integration. */
export function usableIntegrationQuery(userId, integration) {
  return {
    ownerId: userId,
    address: { $regex: integration === 'google' ? 'google' : String(integration) },
    status: { $nin: [...UNUSABLE_INTEGRATION_STATES] },
  }
}
