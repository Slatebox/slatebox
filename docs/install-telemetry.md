# Anonymous install count

Self-hosted Slatebox counts installs anonymously, so we can tell whether people install it, which
versions run, and where installs fail. It is on by default and easy to turn off. It never sends an
email, a name, a host name, an address or anything about your slates.

The installer's plan says it in one line, before anything is sent:

> Privacy: Sends an anonymous install count (version, OS, a random id). Turn off: --no-telemetry.

## Counting servers and names

The seven-day count uses distinct server IDs that sent a heartbeat. It includes local
servers and is independent of names claimed under `slatebox.team`. The counts can overlap.
Neither count measures new installs or people. The installer and the server use different IDs.

An operator may separately report a custom HTTPS hostname once, after installation or with
`npx slatebox hostname`. This requires an interactive yes, defaults to No and sends no
telemetry or registration ID. Slatebox Cloud keeps the name, time and a hash of a separate
removal key for 180 days in `installHostnames`. Only Cloud administrators can view reports.
Remove one with `npx slatebox hostname --off` on the installing computer. Add `--name <install>`
as needed. See the [installer instructions](../packages/slatebox/README.md#optional-private-hostname-report).

## Counts that stay on your server

Admin's overview on your server counts videos made, copies opened of shared presentations, what people
kept and discarded in Ask Slatebox, requests it refused and pages that broke. They are totals by day in
your server's own database, with no person, slate or content in them, and no ping carries them.
A browser with Do Not Track or Global Privacy Control on is not counted. Set `growth.enabled` to
`false` in the server's settings to turn these counts off.

## What is sent

To `POST https://app.slatebox.com/api/install-ping`, one small JSON object per event:

| Event | Sent by | When |
| --- | --- | --- |
| `install_previewed` | the installer | when it shows the plan of `npx slatebox install`, before you approve it (not for `--dry-run` or `slatebox plan`) |
| `install_started` | the installer | after you approve the plan of `npx slatebox install` |
| `install_completed` | the installer | when the install ends: `outcome` `ok`, or `fail` with the failing step's name |
| `upgrade_completed` | the installer | after `npx slatebox upgrade` changed something: `ok`, or `fail` with the step |
| `active` | your server | once every 7 days while it runs, the first an hour after it starts |

Every field, and nothing else (Slatebox Cloud refuses any other field):

| Field | Example | |
| --- | --- | --- |
| `event` | `install_started` | one of the five above |
| `version` | `2.17.14` | the Slatebox version installed or running |
| `installerVersion` | `0.5.7` | the installer's version (not in `active`) |
| `method` | `npx` | how it was installed: `npx`, `docker` or `compose` |
| `os`, `arch` | `linux`, `x64` | the operating system and processor type of what sent it |
| `installId` | a UUID | random, made where it is sent from; never derived from the computer |
| `outcome`, `step` | `fail`, `health` | `*_completed` only; `step` only with `fail` |
| `reason` | `pull_timeout` | `fail` only: why, as one code from a fixed list (below); never the error's text |
| `docker` | `29.4` | `fail` only: the Docker version, major and minor only |
| `disk` | `5-20` | `fail` only: free disk in GB where the install keeps its files, as a range: `0-5`, `5-20`, `20-100`, `100+` |
| `seats` | `2-10` | `active` only: people with an account, as a range: `1`, `2-10`, `11-50`, `51+` |

The installer keeps its id in `~/.slatebox/installs/<name>/telemetry.json` (delete it for a new
one). Your server makes its own and keeps it in its database (`systemSettings`, `installTelemetry`).

An installer `install_started` looks like this:

```json
{"event":"install_started","version":"2.17.12","installerVersion":"0.5.7","method":"npx","os":"darwin","arch":"arm64","installId":"0b7f3c4e-2d1a-4c5b-9e8f-1a2b3c4d5e6f"}
```

an install that stopped while downloading the image like this:

```json
{"event":"install_completed","version":"2.59.0","installerVersion":"0.8.4","method":"npx","os":"linux","arch":"x64","installId":"0b7f3c4e-2d1a-4c5b-9e8f-1a2b3c4d5e6f","outcome":"fail","step":"image","reason":"pull_timeout","docker":"29.4","disk":"5-20"}
```

The reason codes are `docker_missing`, `docker_not_running`, `docker_permission`, `pull_timeout`,
`pull_denied`, `disk_full`, `arch_unsupported`, `cpu_unsupported`, `network`, `port_in_use`,
`image_invalid` and `unknown` (`packages/slatebox/src/failure.mjs`). The installer prints the same
code's next step and a link to it in the
[install guide's troubleshooting](https://docs.slatebox.com/installation/install-with-docker/#when-the-installer-stops).
A check that fails before the plan is shown (no Docker, a port taken) sends nothing: nothing is sent
before the Privacy line.

and a server's weekly `active` like this:

```json
{"event":"active","version":"2.17.14","method":"npx","os":"linux","arch":"x64","installId":"1c8a4d5f-3e2b-4d6c-af90-2b3c4d5e6f70","seats":"2-10"}
```

## What Slatebox keeps

Slatebox Cloud stores those fields, when the ping arrived, and the country Cloudflare names for the
request (the `CF-IPCountry` header), if any. The install count stores no IP address: the app uses
it in memory only, to limit requests (30 an hour per address). Like any request to
app.slatebox.com, it passes through Cloudflare and our web server on the way. Each ping is deleted after 180 days. Only
counts are ever read out (Admin › Installs on Slatebox Cloud): installs started, finished and
failed (by step and by reason), upgrades, and installs running in the last 7 days by version, method, people
range and country. A second weekly ping from the same install within 6 days is dropped.

## Turning it off

Any of these turns it off:

- `npx slatebox install --no-telemetry`, or `telemetry: off` in an answers file. The installer sends
  nothing, and tells your server (`SLATEBOX_TELEMETRY=off`), so it sends nothing either. The install
  record keeps it off for later runs and upgrades; `--telemetry` turns it back on.
- `SLATEBOX_TELEMETRY=0` (or `off`) in the environment of the installer or the container.
- `DO_NOT_TRACK=1` in the environment of the installer or the container.
- **Admin › Registration › Anonymous install count** on your server: the weekly ping stops. When the
  container's settings turned it off, the switch says so and cannot turn it back on.

It is also off on Slatebox Cloud itself, in a development run of the app, in a copy of the installer
run from a git checkout (unless `SLATEBOX_TELEMETRY=1`; such an install is recorded off, so its
server sends nothing either), and in the image's own test containers.

The installer's plan shows the Privacy line for every install, change, upgrade and export. A server
started without the installer (`docker run`, or an existing install that updates itself to a release
with the count) does not see a plan: its start log says `Install count: on ...` and its first ping
goes out an hour after it starts. Set `SLATEBOX_TELEMETRY=0` or `DO_NOT_TRACK=1` before then, or turn
it off in Admin › Registration.

## Never in the way

Every ping is fire-and-forget with a short timeout (3 seconds for the installer, 5 for the server).
The installer gives pings at most 2.5 seconds at the end of a run. A Slatebox Cloud that is slow,
down or refusing never changes how an install or upgrade ends, and the server tries a failed weekly
ping again a day later.

## Where it is in the code

- The installer: `packages/slatebox/src/telemetry.mjs` (the choice, the payload, the send).
- Your server: `web/app/server/installs/telemetry-core.mjs` and `telemetry-meteor.js`.
- Slatebox Cloud: `web/app/server/installs/pings-core.mjs` and `pings-meteor.js`.
- The image's settings: `self-host/rootfs/opt/slatebox/lib/settings.mjs` (`telemetrySetting`).

Registration, which sends your email, is separate and opt-in only: [Install registration](install-registration.md).
