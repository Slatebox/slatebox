# Install registration

Registering a self-hosted install is optional. It tells Slatebox who runs it. Nothing else
reports: there is no anonymous ping, and a self-hosted server never sends anything itself.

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
the install is registered. Nothing else ever sends: not the server, not the host updater.

Slatebox Cloud stores those fields, when the registration was made, when it last heard from it,
and how many upgrades it reported. It stores no IP address, host name, team address or slate data.

## Removal

The answer to a registration carries a removal token: an HMAC of the install id under a key only
Slatebox Cloud holds, so no token is stored there. It can remove or update that one registration
and nothing else. Any of these deletes the row at once:

- `slatebox register --off` (`DELETE .../<installId>` with the token).
- **Admin › Registration** on the self-hosted server: Remove sends the same `DELETE` from the
  admin's browser (CORS, no cookies). If the browser cannot reach Slatebox Cloud, the record is
  cleared on the server and the installer finishes the removal at its next run.
- The link `https://app.slatebox.com/installs/remove/<installId>?t=<token>`. Opening it shows one
  button; only pressing it removes. Every email Slatebox sends to a registration carries this link
  as its unsubscribe link.
- An administrator of Slatebox Cloud, in **Admin › Installs**.

## Retention

A registration with no contact (an install or an upgrade) for two years is deleted by a daily
sweep. Removal is immediate and keeps no copy.

## Where it lives

- Installer: `packages/slatebox/src/register.mjs`. The local file is
  `~/.slatebox/installs/<name>/registration.json` (mode 0600). The server's record is the
  `systemSettings` row `installRegistration`, written by the installer through `docker exec` (or
  `kubectl exec`) with the values in the script on standard input, never in arguments.
- Slatebox Cloud: `web/app/server/installs/registrations-core.mjs` (fields, token, routes,
  retention) and `registrations-meteor.js` (the `installRegistrations` collection, the methods
  behind Admin › Installs). Off Slatebox Cloud the routes answer 404.
- Self-hosted page: `web/app/imports/ui/pages/admin/Registration.jsx` and
  `web/app/server/installs/registration-local.mjs`.
- Limits: 10 registrations an hour from one address, 60 updates or removals.
