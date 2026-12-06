# Slatebox app — working notes

Canonical Meteor 3.6.1 product app. Canvas engine comes from the sibling
library repo `../slateboxjs-v2` (SlateboxJS v3).

AGENTS.md holds the product rules agents follow (Learn: every course varies its interactions by concept).

## Engine source

Tracked `package.json` keeps the registry pin for `slateboxjs`. Do not switch
it to a `file:` dependency: a copied local build goes stale and is easy to
confuse with a published one. To try local engine changes, build
`../slateboxjs-v2` and link it for your own run only; never commit the link.

## Tests

- Run the tests for what you changed before you open a pull request (library
  `npm test` + `npm run test:e2e`, app `npm run test:port-container` when the
  change is risky).
- A failing test is fixed in the code, or in the test only when the test
  itself is wrong. Never loosen a test to make it pass.

## Meteor 3.6

- Modern build stack: `web/app/package.json` sets `meteor.modern: true` (SWC transpiler and
  minifier) and `.meteor/packages` has `rspack`: Rspack builds the app code from the two
  `mainModule` entries (client/main.jsx, server/main.js), Meteor builds the Atmosphere packages.
  Settings are in `web/app/rspack.config.js`. What that means in practice:
  - App code must be standard ESM: no imports nested in blocks (use `import()` or move them up).
  - `import()` chunks are plain files under `/build-chunks/<id>.<hash>.js` (public/build-chunks,
    written by the build, git-ignored), not Meteor's `/__meteor__/dynamic-import` fetch. sw.js keeps
    them as static files; server/launch/static-cache.mjs serves them immutable.
  - Never put `"sideEffects": false` in web/app/package.json: Rspack drops the whole app (the
    entry imports client/main.jsx for its side effects).
  - One Rspack client build (ES2015) serves both web.browser and web.browser.legacy; only the
    Meteor packages still differ per arch.
  - Build before/after sizes: `meteor build` then compare web.browser/*.js plus app/build-chunks.
- Live updates: `packages.mongo.reactivity` is `["changeStreams","polling"]`. With
  `MONGO_OPLOG_URL` set, Meteor still opens an oplog tail per server whatever the order says.
- `settings.metrics.methodTiming: true` logs one `[method-timing]` line per 5-minute window
  (server/metrics, from Meteor's `instrumentation` package).

## Settings

No settings file with real values is tracked. Copy
`web/app/settings.example.json` to `web/app/settings.dev.json` (git-ignored)
and fill in the keys you need. Deployed apps read `METEOR_SETTINGS`.

## Dev commands

- Library gates: `cd ../slateboxjs-v2 && npm test && npm run build`.
- Paired real-host gate: `npm run test:port-container` (disposable Meteor 3.6.1
  image + Mongo replica + two-client suite; also `SLATEBOX_LIBRARY_SOURCE=registry`).
