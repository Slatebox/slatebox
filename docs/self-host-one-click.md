# One-click Slatebox: targets and how each goes live

Slatebox self-host is one container image (`ghcr.io/slatebox/slatebox`: the app, live
collaboration and MongoDB, with single sign-on built in and off until turned on) and one installer
(`npx slatebox install`). Every one-click route below runs that same image. The files live in
[`self-host/one-click/`](../self-host/one-click/README.md); `render.mjs` keeps them on the
installer's versions and `scripts/one-click.test.mjs` fails when they drift.

Nothing here is published yet. Each target lists what only the owner can do to make it live.

## Where a one-click install ends up

- **Cloud servers** (DigitalOcean, AWS, Hetzner, Akamai/Linode, Vultr and any cloud with
  cloud-init): the server is prepared at boot (Docker, Node.js, the installer, the pinned image
  pulled ahead). At the first login, a prompt asks "Set up Slatebox now?". Yes runs
  `slatebox install`, which offers:
  - **a free team address, `https://<name>.slatebox.team`.** The person approves one code in a
    browser (a QR code is shown for a phone); Slatebox Cloud claims the name for them and sends the
    install its tunnel token. No DNS, open ports or certificates. Names are never given to anyone
    else.
  - **their own domain.** They point its DNS at the server and Slatebox gets its own certificate.
- **Hosting platforms** (Render, Railway, Fly, CapRover, Coolify): the platform gives the
  container its address and HTTPS. No `slatebox.team` name yet (see [Next app change](#next-app-change)).
- **Home servers** (Umbrel, CasaOS, Unraid, Portainer): the local network, port 7070.

A team address always needs a person to approve the claim in a browser, so no image claims a name
by itself when the server boots. That is why the name is picked at the first login, not in the
cloud's create form.

## Targets, ranked by reach for the effort

| # | Target | File | Works today without the owner? | Address |
| --- | --- | --- | --- | --- |
| 1 | Any cloud with cloud-init: Hetzner, AWS, Google, Azure, OVHcloud, Scaleway, DigitalOcean | `vm/cloud-init.yaml` | Yes: paste it as user data | team address or own domain |
| 2 | AWS (CloudFormation "Launch Stack") | `vm/aws/slatebox.cfn.yaml` | Yes, uploaded by hand in the console; the button needs the template in S3 | team address or own domain |
| 3 | DigitalOcean Marketplace 1-Click | `vm/digitalocean/slatebox.pkr.hcl` | No: vendor approval | team address or own domain |
| 4 | Akamai (Linode) StackScript / Marketplace | `vm/linode-stackscript.sh` | StackScript: once published from an account; Marketplace: vendor form | team address or own domain |
| 5 | Vultr Marketplace; AWS Lightsail launch script | `vm/vultr-vendor-data.sh` | Lightsail: yes, pasted as the launch script; Vultr: vendor registration | team address or own domain |
| 6 | Render button, Railway template, Fly | `apps/render`, `apps/railway`, `apps/fly` | Fly: yes (`fly launch`); the others need a public repo or a workspace | the platform's address |
| 7 | CapRover, Umbrel, CasaOS, Unraid, Portainer | `apps/…` | Portainer: yes (template URL); the stores review a pull request | local network |
| 8 | Coolify | `apps/coolify` | No: its catalog needs 1,000 GitHub stars | the platform's address |
| — | Kubernetes / Helm | `npx slatebox export --format helm` | Yes: the installer writes the chart | your ingress |
| — | DigitalOcean App Platform, Cloud Run, Azure Container Apps | — | Not a fit: no persistent disk for the built-in database | — |
| — | Hetzner Apps catalog | — | Not taking new apps | — |

## Each target

### 1. Any cloud (cloud-init)

**For people:** create an Ubuntu 24.04 (or 22.04, Debian 12) server with 2 GB of memory, paste
`vm/cloud-init.yaml` into the "user data" or "cloud config" box, wait two minutes, log in.

- Hetzner Cloud: Create server › Cloud config. Or
  `hcloud server create --name slatebox --type cx22 --image ubuntu-24.04 --user-data-from-file cloud-init.yaml`.
- Google Cloud: metadata key `user-data`.
- Azure: Advanced › Custom data.
- DigitalOcean (before the 1-Click is listed): Advanced options › Add initialization scripts.

**Owner steps:** publish a docs page ("Start Slatebox on your cloud") that serves the file at a
stable URL and shows the steps above. No account or review is needed.

### 2. AWS CloudFormation

The stack makes one EC2 server in the account's default VPC (Ubuntu 24.04 from Canonical's public
SSM parameter), an encrypted gp3 disk, IMDSv2 only, a security group with 22 (from `SSHFrom`), 80
and 443, and an Elastic IP. Its outputs link EC2 Instance Connect; the first-login prompt takes
over. `cfn-lint` passes.

**Owner steps:**
1. Upload `vm/aws/slatebox.cfn.yaml` to a public-read S3 bucket in the Slatebox AWS account
   (for example `slatebox-templates/slatebox.cfn.yaml`).
2. The "Launch Stack" link is then
   `https://console.aws.amazon.com/cloudformation/home#/stacks/create/review?templateURL=https://<bucket>.s3.amazonaws.com/slatebox.cfn.yaml&stackName=slatebox`.
3. Upload again after each installer release (`render.mjs` rewrites the file).

AWS Marketplace (an AMI listing) needs seller registration and security scans: later.

### 3. DigitalOcean Marketplace 1-Click

A Packer template following DigitalOcean's marketplace-partners guide. It runs their cleanup and
image check from a pinned commit, checked by SHA-256. `packer validate` passes; it has not been
built, because that needs a DigitalOcean token.

**Owner steps:**
1. Apply as a vendor at <https://marketplace.digitalocean.com/vendors>, signed in as the Slatebox
   account.
2. Once the Vendor Portal opens: `export DIGITALOCEAN_TOKEN=<that account's token>`, then
   `packer init` and `packer build self-host/one-click/vm/digitalocean/slatebox.pkr.hcl`.
3. Submit the snapshot with the listing: name, short description, logo, "Getting started" text
   (the first-login steps above), support link, recommended size 2 GB.
4. Rebuild and resubmit after each installer release.

DigitalOcean's App Platform button is not used: App Platform has no volumes, so the built-in
database would be lost on each deploy.

### 4. Akamai (Linode)

**Owner steps:** create a public StackScript from `vm/linode-stackscript.sh` in the Slatebox Linode
account (anyone can then deploy it). For the Marketplace, fill in Akamai's partner form; they ask
for the same script as an Ansible playbook in their repository.

### 5. Vultr and AWS Lightsail

`vm/vultr-vendor-data.sh` is the vendor data of an imageless Vultr Marketplace app. The same file
works as a Lightsail launch script (Create instance › Add launch script).

**Owner steps:** register as a Vultr Marketplace vendor and create the app with that script.
Lightsail blueprints have no public way to submit; the launch script covers it.

### 6. Render, Railway, Fly

Each runs the image with `/data` on a volume, its own HTTPS, and `SLATEBOX_UPDATES=notify`. The
first admin: run `slatebox setup-link` in the platform's shell.

**Owner steps:**
- Render: put `apps/render/render.yaml` at the root of a public Slatebox repository and link
  `https://render.com/deploy?repo=<that repository>`.
- Railway: follow `apps/railway/README.md` in a Slatebox Railway workspace, then publish the
  template.
- Fly: nothing to publish; link the docs page (`fly launch --config fly.toml`).

### 7. Home server stores

**Owner steps** (each a pull request or form in the owner's name, reviewed by that project):
- Unraid: submit at <https://ca.unraid.net/submit> (a repository holding the XML and a
  `ca_profile.xml`).
- CasaOS: pull request to the CasaOS AppStore repository.
- umbrelOS: add 3 screenshots, pull request to `getumbrel/umbrel-apps` (the image is already
  pinned by digest, as the store requires).
- CapRover: pull request to `caprover/one-click-apps` (`public/v4/apps/slatebox.yml` and a logo).
- Portainer: nothing to submit; people add the template URL in Settings › App Templates once
  `apps/portainer/templates.json` is served from a stable URL.

### 8. Coolify

Its service catalog needs 1,000 GitHub stars first. The template is ready for then.

### Hosting partners

PikaPods and Elestio host open-source apps for their own customers. Optional: email them
(hello@pikapods.com; Elestio's contact form).

## Security, updates and backups on a cloud server

- **No shared passwords or keys in any image.** The server images and scripts only install Docker,
  Node.js, the installer and the image. Every secret (database passwords, the key that encrypts
  saved keys, API keys) is made on that server when Slatebox first starts, kept in its data and in
  `/root/.slatebox/installs/slatebox/secrets.env` (mode 0600), and never printed. Nobody can sign up
  until the one-time setup link is used; the installer prints it only to the terminal.
- **Firewall.** Only 22 (SSH), 80 and 443 are open. With a team address Slatebox listens on
  127.0.0.1 only and the tunnel connects out, so 80 and 443 matter only for your own domain.
- **A team address can't be taken over.** The image never claims a name. A claim needs a person
  signed in to Slatebox Cloud to approve a code, a name has one live claim at a time, and a released
  name stays with the account that held it.
- **Updates.** The system installs its own security updates (unattended-upgrades). Slatebox starts
  on the image the installer pins by digest, then updates itself from signed releases each night
  (04:00 to 06:00 UTC, minor and patch releases, after a backup, rolled back if the new version
  fails). `sudo slatebox updates` changes that; `sudo slatebox upgrade` updates now.
- **Backups.** A backup each night at 03:00, the last 14 kept, in
  `/root/.slatebox/installs/slatebox/backups` on the same disk. Copy them off the server: install
  with `--backups s3://bucket/prefix`, or turn on your cloud's server backups or snapshots. Backups
  do not hold the key in `secrets.env`, so keep that file somewhere safe as well.
- **Running the script again** is safe: it skips what is already in place. The login prompt stops
  once Slatebox runs.

## Kubernetes

`npx slatebox export --format helm --out <dir>` writes a Helm chart from the same objects
`slatebox install --target k8s` applies, so the chart cannot drift from the installer. `helm lint`
passes on it. A chart in a public repository (Artifact Hub) can come later; there is no separate
chart to keep in step.

## What was checked

- `vm/vultr-vendor-data.sh` (the same script as the others) in an Ubuntu 24.04 container on the
  build box, with the host's Docker standing in: setup in 24 seconds, installer 0.4.1, the pinned
  image pulled, firewall on (22, 80, 443), the login prompt shown and "n" handled, the login
  message, and a quiet login once installed. Earlier, on a fresh Ubuntu 24.04 VM: setup in about
  45 seconds, `slatebox install --local --yes` healthy in 10 seconds, and
  `slatebox plan --team-address <name>` checked a name and planned the tunnel. The browser approval
  of a real name has not been done.
- `vm/cloud-init.yaml` passes `cloud-init schema`; `vm/aws/slatebox.cfn.yaml` passes `cfn-lint`
  and boots exactly that cloud-init file (test); `vm/digitalocean/slatebox.pkr.hcl` passes
  `packer validate`; shellcheck is clean on every script; the installer's Helm chart passes
  `helm lint`; every YAML, XML, TOML and JSON file parses.
- The platform setting (an `https://` address, `SLATEBOX_HTTPS=off`, `PORT=7070`) in a container:
  healthy, and `slatebox setup-link` prints a link.

## Next app change

Two small app changes would give the platform and home server templates the same result as the
cloud servers:

1. **Claim a team address from the setup page.** The container already reads a tunnel token from
   `/data/tunnel/token`. If its "not set up yet" page offered "Get a free team address", showed
   the sign-in code and wrote the token itself, every store install would end at
   `https://<name>.slatebox.team` with no terminal and no open ports.
2. **The first-admin link without a terminal.** Some home server stores give people no shell for
   `slatebox setup-link`. A setup code passed as a setting, or shown once in the container log,
   would cover them.
