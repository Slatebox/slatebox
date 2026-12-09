# Install registration

Registering a self-hosted install is optional. It tells Slatebox who runs it. Apart from it,
installs send only the [anonymous install count](install-telemetry.md) (no email or name; off with
`--no-telemetry`), and a self-hosted server sends nothing else itself, except feedback a person
chooses to send to Slatebox; admins can turn that off ([Send feedback](feedback.md)).
While an install is registered, that feedback carries its install id and a proof signed with its
removal token, so Slatebox Cloud knows it came from a registered install. The token itself is never sent.

## In the installer

`npx slatebox install` asks once, at the end, after the health checks:

- Email (Enter skips). Skipping is the default.
- Company (Enter skips), only after an email.

Nothing is asked with `--yes`, `--json`, an agent, or with nobody at the terminal. Consent comes
from the command line only:

| Flag | What it does |
| --- | --- |
| `--register <email>` | registers without asking |
| `--register-company <name>` | the company, with `--register` |
| `--no-register` | skips, and does not ask |

`SLATEBOX_INSTALL_*` variables and answers files never register. An agent that installs Slatebox
asks the person first and passes `--register` only with the address they gave
(`slatebox agent-prompt` says so).

Later: `slatebox register you@example.com` registers, `slatebox register` shows it, and
`slatebox register --off` removes it.

## What is sent

Once, to `POST https://app.slatebox.com/api/v1/install-registrations`:

| Field | Example | |
| --- | --- | --- |
| `email` | `ops@example.com` | as typed |
| `company` | `Acme` | optional |
| `version` | `0.4.0` | the installer version |
| `method` | `local`, `ssh`, `k8s` | how it was installed |
| `os`, `arch` | `linux`, `x64` | the computer that ran the installer |
| `teamSize` | `small`, `team`, `large`, `custom` | the install size chosen |
| `installId` | a UUID | random, made by the installer |

`slatebox upgrade` sends the same fields again, without the email (`PUT .../<installId>`), while
the install is registered. Nothing else ever sends a registration: not the server, not the host
updater. (The anonymous install count is separate: [install-telemetry.md](install-telemetry.md).)

Slatebox Cloud stores those fields, when the registration was made, when it last heard from it,
and how many upgrades it reported. It stores no IP address, host name, team address or slate data.
The company is what the installer sent last: an upgrade without one clears it.

## Confirming the email

Anyone can type any address, so an address is not taken on trust. Slatebox Cloud sends one email to
it with a confirmation link (`https://app.slatebox.com/installs/confirm/<installId>?t=<token>`).
Opening the link shows one button; only pressing it confirms. Until then, nothing else is sent to
that address, the registration is not counted in Admin › Installs, and it is deleted after a
week. A new address on the same install is confirmed again. A registration made before this step
existed is asked to confirm at its next `slatebox upgrade`.

## Removal

The answer to a registration carries a removal token: an HMAC of the install id under a key only
Slatebox Cloud holds, so no token is stored there. It can remove or update that one registration
and nothing else. Any of these deletes the row at once:

- `slatebox register --off` (`DELETE .../<installId>` with the token).
- **Admin › Registration** on the self-hosted server: Remove sends the same `DELETE` from the
  admin's browser (CORS, no cookies). If the browser cannot reach Slatebox Cloud, the record is
  cleared on the server and kept only as the install id and its token. The installer finishes the
  removal at Slatebox Cloud at its next run (`slatebox upgrade` or `slatebox register --off`),
  from any computer that can reach the server, even one without the local registration file.
  Until then Slatebox Cloud still holds it.
- The link `https://app.slatebox.com/installs/remove/<installId>?t=<token>`. Opening it shows one
  button; only pressing it removes. Every email Slatebox sends to a registration carries this link
  as its unsubscribe link.
- An administrator of Slatebox Cloud, in **Admin › Installs**.

## Retention

A registration with no contact (an install or an upgrade) for two years is deleted by a daily
sweep, and one not confirmed a week after its email was sent is deleted by the same sweep. Removal
at Slatebox Cloud is immediate and keeps no copy.

Admin › Installs on Slatebox Cloud counts every confirmed registration (the counts come from the
whole collection) and lists the newest 500.

## Where it lives

- Installer: `packages/slatebox/src/register.mjs`. The local file is
  `~/.slatebox/installs/<name>/registration.json` (mode 0600). The server's record is the
  `systemSettings` row `installRegistration`, written by the installer through `docker exec` (or
  `kubectl exec`) with the values in the script on standard input, never in arguments.
- Slatebox Cloud: `web/app/server/installs/registrations-core.mjs` (fields, tokens, confirmation,
  routes, retention), `registration-methods.mjs` (the methods behind Admin › Installs and Admin ›
  Registration, and the MongoDB store) and `registrations-meteor.js` (the glue). Off Slatebox Cloud
  the routes answer 404.
- Self-hosted page: `web/app/imports/ui/pages/admin/Registration.jsx` and
  `web/app/server/installs/registration-local.mjs`.
- Limits: 10 registrations an hour from one address, 60 updates or removals.
