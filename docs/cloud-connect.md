# Slatebox Cloud Connect

> **Not yet available.** Cloud Connect ships dark: every switch is off by default, on Slatebox Cloud
> and on self-hosted servers. It is being tried with a few teams first.

Cloud Connect pairs a self-hosted Slatebox server with a team on Slatebox Cloud. The server stays
where it is. The Cloud team covers what Connect adds:

- **Slatebox's own vendor apps.** People connect vendor accounts (HubSpot, Dropbox and Box first)
  through apps Slatebox registered and had reviewed, with nothing for your admin to register.
- **Live listening and agent models with no keys.** Speech to text for Slatebox Live and the agent's
  models run on Slatebox Cloud, paid through your Cloud team.

Everything your server already does stays free and unchanged. Integrations stay free for anyone who
registers their own apps, and an app you registered yourself always wins over Connect. Connect is the
managed path, not a gate.

## Pairing

1. In **Admin › Slatebox Cloud Connect**, an administrator of your server clicks **Connect to Slatebox
   Cloud**. Your server makes two key pairs (Ed25519 for signing, X25519 for receiving sealed
   hand-offs) and seals the private halves with `SLATEBOX_KEY_ENCRYPTION_KEY`. Without that key,
   pairing is refused.
2. The page shows a code, a link, the key's fingerprint and your server's address. The sign-in is
   bound to that key and that address: an owner or admin of your Cloud team opens the link on Slatebox
   Cloud, which shows their team, the same fingerprint and the same address. They compare them with
   your server's page, read what passes through Cloud (below) and the Connect terms, and approve.
3. Your server registers its **public** keys with the short-lived sign-in it was given. Cloud takes
   only the key and the address that were approved, and uses the sign-in up at once: one approval
   pairs one server. From then on your server signs each request itself: a 60-second assertion bound
   to the method, the address and the exact body, used once. Cloud stores no secret of yours.
4. If your server's address is public, Cloud checks it once: it asks
   `<address>/.well-known/slatebox-connect` for your server's public keys. When they match, the
   address is marked confirmed. A private address can't be checked from the internet and works
   unconfirmed; pages that show it say which it is.

Every connection Connect needs is opened by your server (outbound https), so Connect works behind
NAT and firewalls that allow outbound https to `app.slatebox.com`. The one request Cloud makes to your
server is the address check above, for a public address only, and nothing depends on it. Your people are known to Cloud only by a pseudonymous id (an HMAC of their account id with a
salt that stays on your server); no email address or name is sent.

## What passes through Slatebox Cloud

| Flow | What Slatebox Cloud sees | What it keeps |
|---|---|---|
| Pairing | The server name, its address, its public keys and their fingerprint, its version, and the Slatebox Cloud admin who approves it | The server record. Your server is told the approver's name, never their email address. |
| Every request | The server id, a pseudonymous person id, the route, the status, the size and the duration | The time it was last seen and counters. Logs keep the route only, never bodies or headers. |
| Connecting a vendor account | The vendor, the scopes, the vendor account id, and the access and refresh tokens while they are exchanged | A record that the connection exists, and the refresh token, encrypted. Opening it takes a key your server keeps; your server sends that key with each renewal or disconnect, and Slatebox Cloud drops it when the request ends. No access token is kept. |
| Renewing and revoking | The refresh token, the key that opens it and the new access token, while the request runs | The renewed refresh token, encrypted the same way |
| Vendor API calls (HubSpot, Dropbox, Box) | Nothing. They go straight from your server to the vendor. | Nothing |
| Agent models (only if you turn them on) | Prompts and answers, in memory only, and the pseudonymous person id | Billing records (the server, the pseudonymous person id, the agent feature and the cost) and request counts with no person id. Never a prompt or an answer. |
| Live listening (only if you turn it on) | Call audio and transcripts, in memory only | Minutes, in the same billing records |

**Never sent to Slatebox Cloud:** email addresses and names, slate contents (except inside an agent or
listening request a person makes), your server's database, and your server's own keys and apps.

## Connecting a vendor account

The access token stays with your server. Cloud keeps the refresh token under a **split key**: it is
encrypted with a key derived from Cloud's own key and a per-connection key (`grantKey`) that your
server keeps. Cloud alone cannot open it at rest; your server alone holds no refresh token. Your server
sends the `grantKey` with each renewal and each disconnect, and Cloud drops it when that request ends,
so during a renewal Cloud does see the refresh token and the new access token it seals to your server.

1. A person clicks Connect. Your server asks Cloud to start (signed), with the person's pseudonymous
   id and a state tied to that person and their browser.
2. Every time, Cloud shows a page of its own: the Cloud team the server is paired with and who paired
   it (Cloud's own records), the server's name, its address (marked confirmed or not), its key
   fingerprint, and that the data goes straight to that server. Nothing skips it: Continue posts a
   one-time value from that page together with a cookie the page set, and a vendor's answer to a
   sign-in nobody continued is refused. Then the vendor's own sign-in page.
3. The vendor returns to Slatebox's registered callback. Cloud exchanges the code with Slatebox's app
   secret, refuses (and hands back) any grant wider than asked, and seals the access token and the
   `grantKey` to your server's key.
4. The browser comes back to your server with a single-use code (never a token). Your server redeems
   it (signed), opens it with its own key and keeps the token in its vault.

Your server then calls the vendor directly. Renewals go through Cloud with the `grantKey`; if Cloud
can't be reached, the connection shows "Renewing through Slatebox Cloud…" and tries again from 30
seconds up to 10 minutes. It is not marked as needing a new sign-in.

Only vendors whose access tokens expire within 12 hours are offered this way (HubSpot about 30
minutes, Dropbox 4 hours, Box 1 hour), so a token already handed out stops working soon after a
server is removed.

## Agent models and Live listening

- **Agent models.** A provider named "Slatebox Cloud" appears in AI control while paired and switched
  on. It speaks the OpenAI chat protocol your server already uses; its model names are agent features
  (`slatebox:workshop`, `slatebox:generation`, ...) and Cloud picks the real model. Text only:
  pictures, audio and tools other than Slatebox's own are refused. Each feature bound to it keeps a
  fallback to one of your own providers.
- **Live listening.** Speech to text for Slatebox Live from Cloud's provider, with its model-training
  opt-out. Audio and transcripts stay in memory.

Your server's admin page shows what your Cloud team includes and this month's use, and links to
slatebox.com for plans. It shows no prices.

## Revocation

- **Disconnect on your server.** Each connection made through Cloud is ended at the vendor, Cloud is
  told, and your server wipes its keys, salt and those connections whatever Cloud answered. If Cloud
  can't be reached, the delete is retried for 7 days; the wiped keys already stop all use.
- **Remove server on Slatebox Cloud** (a team owner or admin, or Slatebox for abuse). Cloud deletes the
  server's public keys and every sealed refresh token at once, so nothing can be renewed. Access
  tokens already handed out keep working until they expire: at most a few hours, never more than 12.
  On its next request your server learns it was removed, deletes those connections, ends Dropbox
  tokens itself, and shows when it happened. Pausing a server is reversible and wipes nothing.
- **The vendor revokes.** The next renewal is refused and the connection needs a new sign-in.
- **One connection disconnected while Cloud can't be reached.** It is removed from your server at
  once; its `grantKey` is kept, sealed, and the revoke at the vendor is tried again every ten minutes.
  After 7 days your server tells Cloud to forget it instead (which needs no key; the sealed refresh
  token is deleted, though nothing then ends it at the vendor).
- **A vendor switched off on Cloud** (its terms changed, say): new connections and renewals both stop;
  people connect it again with your own app. Revoking still works.
- **A person leaves your server.** Cloud forgets their connections and their pseudonymous id (tried
  again later if Cloud can't be reached).
- **Removing or pausing a server** also closes its Live listening streams.
- **A server not seen for 90 days** ends, and its sealed refresh tokens are deleted.

## Limits

3 servers per Cloud team (Slatebox can raise it), 40 sign-in starts a minute and 300 a day per address, 30 vendor
sign-ins an hour per server and 5 per person, hand-off codes single use for 2 minutes, 12 renewals an
hour per connection, 60 agent requests a minute per server and 10 per person (requests that name no
person count as one person), 2 MB per request, a bounded answer length per agent feature, 2
listening streams per server and 4 per team. Every team has a daily spending ceiling: its admin sets
it, or Slatebox's default applies; a team admin can also give each server a share of it. Slatebox
Cloud has its own daily ceiling for all teams together, set well above any one team's.

Bad signatures are counted against the address they come from, never against the server they name,
so nobody can lock your server out by naming it. A request signed twice is refused; each request and
each retry carries a fresh signature.

## When Slatebox Cloud is down

- Pairing and new connections say Cloud can't be reached and to check outbound https.
- Connected vendor accounts keep working until their access token expires, then renew with backoff.
- Agent features bound to Cloud use their fallback provider, or say they are unavailable.
- Live listening marks the gap on the slate and uses your own speech-to-text binding if one is set.
- A server that is not paired never contacts Cloud. Connections through your own apps are unaffected.

## Switches

- **On a self-hosted server:** `settings.public.selfhost.cloudConnect: true` shows the admin page.
  Each service (agent models, Live listening, vendor accounts) is switched on there by an administrator.
- **On Slatebox Cloud:** `settings.cloudConnect` with `enabled`, `orgs` (the teams allowed to pair),
  `services.{models,listen,broker}`, `vendors.{hubspot,dropbox,box}`, and optionally
  `cloudMicrosPerDay` and `teamMicrosPerDay`. Box stays off until its terms are read, and Dropbox until
  its partner manager confirms in writing.

## Phase 1 status

Built: pairing and revocation from both sides, the assertion check, the broker for HubSpot, Dropbox
and Box, renewals through Cloud, the model relay, the team meter route, the listen relay's session and
metering, abuse limits, audit entries, and both admin pages. Not yet wired: the Live listening socket on
Cloud (the session core is built and tested), the AI control binding of the "Slatebox Cloud" provider
in the request path (the key hook and fallback choice are built), and calls through Cloud's video
provider.
