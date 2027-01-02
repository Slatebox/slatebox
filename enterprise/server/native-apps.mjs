// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The vendor apps a native integration signs people in with (not MCP: oauth.mjs KNOWN_PROVIDERS are
// the MCP vendors). An operator registers one app with the vendor and enters it in Admin › Integration
// apps (integration-apps.mjs) or settings.connectors.oauthApps.<provider>.
//   slack  the Slack app (from the manifest Admin › AI control › Integration apps shows): client id, client secret
//          and the signing secret Slack signs its events, shortcuts and commands with
//          (enterprise/server/slack/).
//   linear the public Linear OAuth app recipes read Linear with: client id, client secret and the
//          webhook signing secret Linear signs its events with (enterprise/server/linear/).
//   miro   the Miro app (REST API v2, boards:read) Import from Miro reads boards with: client id and
//          client secret (enterprise/server/miro/). Until it is added, no Miro row shows anywhere.
//   vanta  the public Vanta integration (Build Integrations › Public, "Uploads documents") that
//          sends signed-off versions into Vanta documents: client id and client secret
//          (enterprise/server/vanta/).
//   canva  the Canva integration (Canva's Connect API, developer portal › Your integrations) that
//          Save to Canva and Import from Canva use: client id and client secret (enterprise/server/canva/).
//          Until it is added, every Canva place says "Canva isn't set up on this server yet".
//   thoropass  the Thoropass partner app (its Integration Partner Program) that sends signed-off
//          versions to Thoropass in one click: client id and client secret
//          (enterprise/server/evidence/connectors/thoropass.mjs). Hidden until it and the Partner
//          API's addresses are entered.
//   clever, classlink  the Slatebox app at Clever and at ClassLink (Slatebox Classes, web/app/server/roster):
//          school sign-in (Clever OIDC, ClassLink LaunchPad) and rostering (Clever Secure Sync's district
//          tokens, ClassLink's OneRoster proxy). Client id and client secret; their redirect addresses are
//          <origin>/oauth/clever and <origin>/oauth/classlink. Until they are entered, no Clever or
//          ClassLink button shows anywhere and those routes answer "not set up yet".
//   azure  the Microsoft Entra app the infrastructure recipe reads Azure with (enterprise/server/infra/
//          cloud-connect.mjs): client id and client secret. One of its own, never the app "Continue with
//          Microsoft" uses, which schools approve (docs/infra-azure.md). Until it is entered, Azure says
//          "Not on yet".
export const NATIVE_APPS = Object.freeze({
  slack: Object.freeze({ name: 'Slack', signingSecret: true }),
  linear: Object.freeze({ name: 'Linear', signingSecret: true }),
  miro: Object.freeze({ name: 'Miro', signingSecret: false }),
  vanta: Object.freeze({ name: 'Vanta', signingSecret: false }),
  canva: Object.freeze({ name: 'Canva', signingSecret: false }),
  thoropass: Object.freeze({ name: 'Thoropass', signingSecret: false }),
  clever: Object.freeze({ name: 'Clever', signingSecret: false, redirectPath: '/oauth/clever' }),
  classlink: Object.freeze({ name: 'ClassLink', signingSecret: false, redirectPath: '/oauth/classlink' }),
  azure: Object.freeze({ name: 'Microsoft Azure', signingSecret: false }),
})
