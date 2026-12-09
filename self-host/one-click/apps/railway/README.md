# Slatebox on Railway

Railway templates are made in Railway's dashboard, not from a file. To make the Slatebox template
(in the account that should own it):

1. New project > Deploy a Docker image: `ghcr.io/slatebox/slatebox:2.17.16`.
2. Settings > Networking: generate a domain on port `7070`.
3. Variables:
   - `SLATEBOX_URL` = `https://${{RAILWAY_PUBLIC_DOMAIN}}`
   - `SLATEBOX_HTTPS` = `off`
   - `SLATEBOX_UPDATES` = `notify`
   - `PORT` = `7070`
4. Right-click the service > Attach volume, mount path `/data`.
5. Deploy, then run `railway ssh -- slatebox setup-link` and open the link to check it works.
6. Project Settings > Generate Template from Project, add the description and icon
   (`https://app.slatebox.com/images/app/icon-512.png`), and publish.

The template's page then offers a "Deploy on Railway" button for the README and the docs.
Each person who deploys it pays Railway for their own usage.
