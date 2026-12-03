# One-click Slatebox

Ways to start your own Slatebox from a cloud's or a home server's app catalog, each built on the
one public image (`ghcr.io/slatebox/slatebox`) and the installer (`npx slatebox install`).
Nothing here is published anywhere yet: see [Owner steps](#owner-steps).

| Folder | What it is | Address people open |
| --- | --- | --- |
| `vm/digitalocean/` | Packer template for a DigitalOcean Marketplace 1-Click Droplet image | `https://<name>.slatebox.team` or your own domain |
| `vm/cloud-init.yaml` | One file to paste as "user data" on any cloud (Hetzner, AWS, Google, Azure, OVHcloud, Scaleway, Akamai, Vultr, DigitalOcean) | the same |
| `vm/linode-stackscript.sh` | The same, as an Akamai/Linode StackScript | the same |
| `vm/vultr-vendor-data.sh` | The same, as the vendor data of a Vultr Marketplace app | the same |
| `apps/render/render.yaml` | Render Blueprint (the "Deploy to Render" button) | `https://<service>.onrender.com` |
| `apps/railway/README.md` | How to make the Railway template (made in Railway's dashboard) | `https://<app>.up.railway.app` |
| `apps/fly/fly.toml` | Fly.io app config | `https://<app>.fly.dev` |
| `apps/caprover/slatebox.yml` | CapRover one-click app | the CapRover app's domain |
| `apps/coolify/slatebox.yaml` | Coolify service template | the domain Coolify gives it |
| `apps/umbrel/slatebox/` | umbrelOS app (manifest and compose file) | `http://umbrel.local:7070` |
| `apps/casaos/docker-compose.yml` | CasaOS / ZimaOS app | `http://casaos.local:7070` |
| `apps/unraid/slatebox.xml` | Unraid Community Applications template | `http://tower.local:7070` |
| `apps/portainer/templates.json` | Portainer app template list | the host's address, port 7070 |

## How the server images work

The server images and scripts (`vm/`) prepare a fresh Ubuntu or Debian server: Docker, Node.js 22,
the `slatebox` installer at the version this repository releases, and the Slatebox image it pins,
pulled ahead of time. They do not start Slatebox. At the first login (SSH, or the cloud's web
console) the person sees:

```
Welcome. This server is ready to run Slatebox ...
Set up Slatebox now? [Y/n]
```

Yes runs `slatebox install`, which asks where the team opens it:

- **A free team address, `https://<name>.slatebox.team`.** The installer checks the name, then the
  person approves one code in a browser (a QR code is shown for a phone). Slatebox Cloud claims the
  name for their account and sends the install its tunnel token. No DNS, no open ports, no
  certificates. Names are never given to anyone else.
- **Their own domain.** They point its DNS at the server; Slatebox gets its own certificate.

The prompt comes back at each login until Slatebox is installed, then never again. With the image
already pulled, the install takes about ten seconds; the installer then prints the one-time setup
link that creates the first admin.

The team address needs a person to approve it in a browser, so no image claims a name by itself
at boot. That is why the name is picked at first login, not in the cloud's create form.

## How the app templates work

The app templates (`apps/`) run the same image on a platform that gives it its own address and
HTTPS (Render, Railway, Fly, CapRover, Coolify) or serves it on the local network (Umbrel, CasaOS,
Unraid, Portainer). Each keeps `/data` on a volume (slates, accounts and the database), sets
`SLATEBOX_UPDATES=notify` (the platform updates the container), and the person runs
`slatebox setup-link` in the platform's terminal for the first admin. These do not get a
`slatebox.team` name today; see [What would make every template one click](#what-would-make-every-template-one-click).

## Keeping them current

`render.mjs` stamps the installer version and the image tag it pins into every file here, and
writes the three one-file scripts from `vm/shared/`. Run it after each installer release:

```sh
node self-host/one-click/render.mjs
node --test scripts/one-click.test.mjs
```

The test fails while anything is out of date, when a template uses a setting the container does
not accept (an unknown setting stops the container), or names an installer command that does not
exist.

## What was checked

- `vm/vultr-vendor-data.sh` (the same script as the others) on a fresh Ubuntu 24.04 VM: Docker,
  Node.js, the installer and the pinned image in about 45 seconds; the login prompt (yes, no, and
  quiet once installed); the login message; `slatebox install --local --yes` healthy in 10
  seconds; `slatebox plan --team-address <name>` on the VM checks the name and plans the tunnel.
  The browser approval of a real name was not done.
- `vm/cloud-init.yaml` passes `cloud-init schema`.
- `vm/digitalocean/slatebox.pkr.hcl` passes `packer validate` (Packer 1.16.3). It has not been
  built: that needs a DigitalOcean token (owner step).
- The platform setting (an `https://` address, `SLATEBOX_HTTPS=off`, `PORT=7070`) in a container:
  healthy, serves the platform host name, and `slatebox setup-link` prints a link for it.
- Every YAML, XML, TOML and JSON file parses; the CasaOS file passes `docker compose config`.
- shellcheck is clean on every script.

## Owner steps

Nothing here needs a payment from anyone who installs Slatebox; each platform bills its own
customer for the server they run.

1. **Merge** this branch through the ship script (it adds files only; no app change).
2. **Docs page.** Publish "Start Slatebox on your cloud" with `vm/cloud-init.yaml` (paste as user
   data) and the StackScript. This reaches every cloud with no review. *(No account needed.)*
3. **DigitalOcean Marketplace.** Apply as a vendor at
   <https://marketplace.digitalocean.com/vendors>, signed in as the Slatebox account. Once the
   Vendor Portal opens: `export DIGITALOCEAN_TOKEN=...` (that account), `packer init` and
   `packer build vm/digitalocean/slatebox.pkr.hcl`, then submit the snapshot with the listing
   (name, short description, logo, "Getting started" text from this README, support link,
   recommended size: 2 GB). DigitalOcean does not publish a review time.
4. **Render and Railway buttons.** Render: copy `apps/render/render.yaml` to the root of a public
   repository and link `https://render.com/deploy?repo=<that repository>`. Railway: follow
   `apps/railway/README.md` in a Slatebox Railway workspace, then publish the template.
5. **Home server stores** (each is a pull request or form in the owner's GitHub name, after review
   by that project):
   - Unraid: submit at <https://ca.unraid.net/submit> (needs a repository holding the XML and a
     `ca_profile.xml`).
   - CasaOS: pull request to the CasaOS AppStore repository.
   - umbrelOS: pin the image by digest, add 3 screenshots, pull request to `getumbrel/umbrel-apps`.
   - CapRover: pull request to `caprover/one-click-apps` (`public/v4/apps/slatebox.yml` and a logo).
   - Portainer: nothing to submit; people add the template URL in Settings, App Templates.
   - Coolify: needs the repository to have 1,000 GitHub stars first.
6. **Hosting partners** (email, no code): PikaPods (hello@pikapods.com) and Elestio list open-source
   apps and share revenue with their authors.

## What would make every template one click

Two small app changes would give the app templates the same result as the server images:

1. **Claim a team address from the setup page.** The container already reads a tunnel token from
   `/data/tunnel/token`. If its "not set up yet" page offered "Get a free team address", showed the
   sign-in code, and wrote the token itself, an Umbrel, CasaOS, Unraid or Portainer install would
   be at `https://<name>.slatebox.team` with no terminal and no open ports.
2. **The first-admin link without a terminal.** Platforms with no shell for their users (some
   home server stores) cannot run `slatebox setup-link`. A setup code given as
   a setting (Render `generateValue`, Railway `${{secret()}}`) or shown once in the container log
   would close that gap.
