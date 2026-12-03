# One-click Slatebox

Ways to start your own Slatebox from a cloud's or a home server's app catalog, each built on the
one public image (`ghcr.io/slatebox/slatebox`) and the installer (`npx slatebox install`).
Nothing here is published anywhere yet. Each target, how it was checked, and what only the owner
can do to make it live: [docs/self-host-one-click.md](../../docs/self-host-one-click.md).

| Folder | What it is | Address people open |
| --- | --- | --- |
| `vm/digitalocean/` | Packer template for a DigitalOcean Marketplace 1-Click Droplet image | `https://<name>.slatebox.team` or your own domain |
| `vm/aws/slatebox.cfn.yaml` | AWS CloudFormation stack ("Launch Stack"): one EC2 server with `cloud-init.yaml` as its user data | the same |
| `vm/cloud-init.yaml` | One file to paste as "user data" on any cloud (Hetzner, AWS, Google, Azure, OVHcloud, Scaleway, Akamai, Vultr, DigitalOcean) | the same |
| `vm/linode-stackscript.sh` | The same, as an Akamai/Linode StackScript | the same |
| `vm/vultr-vendor-data.sh` | The same, as the vendor data of a Vultr Marketplace app, or an AWS Lightsail launch script | the same |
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
`slatebox.team` name today; see [the next app change](../../docs/self-host-one-click.md#next-app-change).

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

## Checks, owner steps and the next app change

See [docs/self-host-one-click.md](../../docs/self-host-one-click.md).
