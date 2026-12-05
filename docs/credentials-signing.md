# Certificates: signing, checking and the issuer key

Slatebox signs its own certificates. A certificate is an Open Badges 3.0 credential (1EdTech OB 3.0,
which is a W3C Verifiable Credential, Data Model 2.0, of type `OpenBadgeCredential`). It carries a Data
Integrity proof made with the `eddsa-rdfc-2022` cryptosuite and an Ed25519 key, a revocation entry in a
Bitstring Status List, and it has an Open Badges 2.0 hosted copy for tools that only read 2.0.

- **Slatebox Cloud** signs as `did:web:slatebox.com` with Slatebox's own key, kept as a sealed prod
  secret and rotated once a year by the owner. The public half is published at
  `https://slatebox.com/.well-known/did.json`. That file is served over HTTPS from our domain, so trust
  in a certificate comes from the domain.
- **A self-hosted server** signs as `did:web:<its own host>`. It makes its own key on first boot, keeps
  it sealed with the server's key-encryption key (`SLATEBOX_KEY_ENCRYPTION_KEY`), rotates it once a
  year, and serves its own `/.well-known/did.json`. Nothing to do. `did:web` needs the server on HTTPS.

Nothing is fetched while signing or checking: the JSON-LD contexts are vendored in
`web/app/server/credentials/contexts/` (updated only with `scripts/credentials-vendor-contexts.mjs`). A credential's
contexts are the VC 2.0 context, the OB 3.0.3 context and 1EdTech's OB 3.0 extensions context
(`https://purl.imsglobal.org/spec/ob/v3p0/extensions.json`, as the spec's examples carry it), which defines the
`1EdTechJsonSchemaValidator2019` type of `credentialSchema`: signing is in JSON-LD safe mode, so an undefined type
would be refused rather than silently left unsigned. Credentials issued before it (two contexts) still check.

## For code that issues certificates (Learn and others)

`web/app/server/credentials/meteor.js` exports `credentials` (the library in `core.mjs`):

| Call | What it does |
| --- | --- |
| `issueCredential({ achievement, recipient, evidence, results?, issuedOn, expires, ref, author?, display? })` | Signs and stores a certificate. `achievement`: `{ name, description, criteria, id?, achievementType?, image?, tag?, alignment?, inLanguage?, resultDescription? }`; `results`: the subject's `Result` entries, each naming a `resultDescription` id; `display` `{ description?, image? }`: how a wallet lists it. Every credential names the 1EdTech JSON schema (`credentialSchema`, `1EdTechJsonSchemaValidator2019`) and carries `awardedDate` and the achievement's `creator` (the author, else this issuer). `recipient`: `{ email?, id?, name? }`; the email is stored only salted and hashed; the name is shown as given. `ref` is your own lookup key (for example `course:<id>/user:<id>`). `author` `{ id, name, url?, description? }`: who issued it when that is not this server (a team or person whose course it hosts): still signed by this server's DID, but the `issuer` profile and `achievement.creator` name the author, and its 2.0 copy uses `/credentials/<id>/ob2/issuer`. Returns `{ id, url, credential }`. |
| `evidenceFromAttestation({ origin, attestationId, contentHash, name? })` (from `core.mjs`) | An evidence entry that points at a signed-off version's public page (`/verify/<id>`) and its hash. |
| `verifyCredential(jsonOrObject)` | `{ ok, problems: [{ code, message }], summary, key, revoked }`. Codes: `not_json`, `too_large`, `not_credential`, `not_open_badge`, `unexpected_shape` (an inline or nested JSON-LD context or keyword: refused so a signed value cannot be renamed past the date and revocation checks), `other_issuer`, `no_signature`, `unknown_key`, `key_retired`, `signature`, `not_yet_valid`, `expired`, `revoked`, `status_unknown`, `not_ready`. |
| `verifyLinked(url)` | The same for a link. This server's own `/credentials/<id>` links are read locally; other addresses go through the capped, public-only fetch. |
| `hostedPage(id)` | What a certificate's own `/verify` page shows: `{ found, check, credential, links }`. |
| `revokeCredential(id, { reason })` | Flips its bit in the status list. Its 2.0 copy then answers 410. |
| `findByRef(ref)` | The certificates issued under your lookup key. |

Public addresses (`routes.mjs`), all JSON:

- `GET /credentials/<id>`: the signed certificate (what a wallet or LinkedIn imports).
- `GET /credentials/<id>/check.json`: `hostedPage(id)`.
- `GET /credentials/<id>/ob2` and `/ob2/badge`, `GET /credentials/issuer/ob2`: the Open Badges 2.0 copy
  (`/credentials/<id>/ob2/issuer`: the issuer of an author's certificate).
- `GET /credentials/status/<listId>`: the signed status list.
- `GET /credentials/issuer/did.json`: the issuer's DID document (what slatebox.com publishes).
- `GET /.well-known/did.json`: the same, only when the issuer is this host (self-hosted, or test with its own DID).
- `POST /verify/credential` with `{ credential }` (an uploaded file's JSON, as an object or text) or `{ url }`.

## Owner: place the prod key (once, then yearly)

Run these on your own computer, not on a server.

1. **Make the key.** From the app repo:

   ```sh
   node scripts/credentials-keygen.mjs --out ~/.config/slatebox-private/credentials/key-2026.json --id key-2026
   ```

   It writes the key file (mode 600, never overwritten) and prints only the key id, the public key
   (`z6Mk…`) and its fingerprint. Keep a copy in your Keychain, as with the key-encryption key.

2. **Publish the public half first** (certificates must never be signed with a key slatebox.com does
   not publish yet). In the marketing repo (`slatebox-home`, branch `release/launch`):

   ```sh
   node ~/Projects/node/app.slatebox.com/scripts/credentials-did.mjs --key key-2026=<public key> --out .well-known/did.json
   ```

   Add to `_headers`:

   ```
   /.well-known/did.json
     Content-Type: application/did+json; charset=utf-8
     Access-Control-Allow-Origin: *
     Cache-Control: public, max-age=300
   ```

   Commit, then deploy the site the usual way (`bash scripts/pages-preview.sh main` from a clean
   worktree; push `release/launch`). Check: `curl -s https://slatebox.com/.well-known/did.json`.

3. **Seal the key into the prod Secret.** Without printing it:

   ```sh
   umask 077
   printf '[{"op":"add","path":"/data/PROD_SLATEBOX_CREDENTIAL_SIGNING_KEY","value":"%s"}]' \
     "$(base64 < ~/.config/slatebox-private/credentials/key-2026.json | tr -d '\n')" > /tmp/credential-key-patch.json
   kubectl --context roscoe-k8s -n slatebox patch secret prod-slateboxenvs --type json --patch-file /tmp/credential-key-patch.json
   rm -P /tmp/credential-key-patch.json
   ```

   and give the app the variable (roscoe-k8s `apps/slatebox/app-prod.yaml`, beside `SLATEBOX_KEY_ENCRYPTION_KEY`):

   ```yaml
   - name: SLATEBOX_CREDENTIAL_SIGNING_KEY
     valueFrom: { secretKeyRef: { name: prod-slateboxenvs, key: PROD_SLATEBOX_CREDENTIAL_SIGNING_KEY, optional: true } }
   ```

   `slatebox-secrets.sh` keeps keys it does not manage, so a later run leaves this one alone.

4. **Roll out and check.** After the next ship (or `kubectl rollout restart deployment/slatebox-prod`), the
   log says `[credentials] signing certificates as did:web:slatebox.com with key key-2026`. Then:

   ```sh
   node scripts/credentials-did.mjs --check
   ```

   It confirms slatebox.com publishes every key the app signs with.

Test (test.slatebox.com) gets its own key the same way (`TEST_SLATEBOX_CREDENTIAL_SIGNING_KEY` in
`test-slateboxenvs`) and its own identity: set `credentials.issuer.did` to `did:web:test.slatebox.com`
in test's settings, and the test app serves its own `/.well-known/did.json`. Nothing goes on slatebox.com.

Without a key, Cloud never makes one: certificates are off. Issuing refuses, and the key and status-list
addresses answer 503 in plain words.

## Yearly rotation

1. Make the new key (`--id key-2027`).
2. Publish both: `credentials-did.mjs --key key-2027=<new public key> --retired key-2026=<old public key>@<today>`, deploy the site.
3. Put the new key in the Secret (step 3 above), and add the old public half to `credentials.retiredKeys`
   in the prod settings: `[{ "id": "key-2026", "publicKeyMultibase": "z6Mk…", "retired": "<today>" }]`.
   Public halves only; the old key file can then be destroyed.
4. Roll out, then `credentials-did.mjs --check`.

Certificates signed before the rotation keep checking. A signature by a retired key dated after its
retirement is refused (`key_retired`). The app logs a reminder when the current key is over a year old.

If a key leaks: make a new one, and remove the leaked key from `retiredKeys` and from did.json. Every
certificate it signed then stops checking (`unknown_key`): issue those again.

## Interop checks still to run by hand

The tests sign and check offline, including a credential that uses the full OB 3.0 vocabulary. A Learn
certificate's credential is validated against the 1EdTech OB 3.0 JSON schema
(`scripts/fixtures/ob3/ob_v3p0_achievementcredential_schema.json`, the JSON-LD adaptation, vendored as published at
`https://purl.imsglobal.org/spec/ob/v3p0/schema/json/`), and `scripts/fixtures/ob3/test-vector.json` is a credential
this code issued with a throwaway key (public key only) that any verifier can check (`scripts/learn-ob3.test.mjs`).
`scripts/ob3-conformance.test.mjs` checks a freshly issued credential the way OB 3.0 section 9 does (schema, recipient
hash, dates, status list, proof against the DID document's key). The Digital Credentials Consortium verifier
(`@digitalcredentials/verifier-core`) was run by hand on 2026-12-05 against a prod probe credential (did:web:slatebox.com,
key-2026: signature, revocation, expiry and schema valid) and against one issued with this code and a throwaway did:key
(signature valid, schema valid via `credentialSchema`). The official 1EdTech validator needs a 1EdTech member login.
Never send a real learner's credential to a third-party verifier. A wallet import (for example the 1EdTech/DCC wallet)
is still a manual check, with a throwaway account's credential.
