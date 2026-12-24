# create-slatebox

`npm create slatebox` runs the Slatebox installer with one command. It is the same as `npx slatebox install`, and it passes any options straight through to it.

Slatebox is the free, open-source (MIT) team canvas for people and agents: an online whiteboard where your team and your agents draw, sort and present together. A self-hosted Slatebox is one container (the app, the live collaboration relay and MongoDB).

```sh
npm create slatebox
```

The installer checks your machine, shows a plan of everything it will do and waits for your yes. You choose the address: this computer only, your own domain with automatic HTTPS, or a free `https://<name>.slatebox.team` address with no DNS or ports to set up.

## What you need

- Node.js 22.13 or newer
- Docker, to run the one-container image

## More

- The `slatebox` package has the installer and all its commands (`status`, `backup`, `upgrade`, `uninstall`): <https://www.npmjs.com/package/slatebox>
- Self-hosting guide: <https://docs.slatebox.com/installation/self-hosting/>

MIT licensed.
