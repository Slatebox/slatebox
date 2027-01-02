# Run your own Slatebox

One container is a complete Slatebox: the app, live collaboration, and the
database. Install Docker, run one command, open one address.

```sh
docker run -d --name slatebox -p 7070:7070 -v slatebox-data:/data ghcr.io/slatebox/slatebox
```

`latest` is the newest release, for linux/amd64 and linux/arm64. It needs no
registry login. Each release is also tagged with its version (`X.Y.Z`, plus
`X.Y` and `X`), listed on the
[package page](https://github.com/Slatebox/slatebox/pkgs/container/slatebox);
to pin one, use its tag or its digest, which
`docker buildx imagetools inspect ghcr.io/slatebox/slatebox:latest` prints.

A start usually takes well under a minute; `docker ps` shows the container as
`healthy` once a slate can be opened. Then make the one-time setup link:

```sh
docker exec slatebox slatebox setup-link
```

Nobody can sign up until the first admin exists. Open the link it prints to
create that account: the server administrator and the owner of the first team.
The link works once and expires in 24 hours; running the command again prints a
new one and ends the last. Until then <http://localhost:7070> says "This
Slatebox isn't set up yet". After that, people sign up and are invited as usual.
With `SLATEBOX_SSO=keycloak`, the link's page also offers single sign-on: the
first account to sign in through it becomes the administrator. After that,
everyone your identity provider lets in joins that first team as a member,
unless they were invited to a team (`SLATEBOX_SSO_DEFAULT_ROLE=none` makes
joining by invitation only).

Everything Slatebox stores is in the `slatebox-data` volume: your slates and
accounts, and the secrets generated for this installation on its first start.
There is nothing to configure and nothing to keep beside the volume.

The operator guide covers a public address and HTTPS, mail, AI drafts,
upgrades, backup and restore, and troubleshooting:
<https://docs.slatebox.com/installation/install-with-docker/>

## What you need

Docker, on a 64-bit Intel or AMD processor with AVX (Sandy Bridge or
Bulldozer, 2011, or newer) or a 64-bit ARM processor with ARMv8.2-A (Apple
silicon, Graviton 2 or later, Raspberry Pi 5; not a Raspberry Pi 4). Those
are MongoDB 8.0's requirements; on an older processor the container stops
and its log says so. Give it 2 GB of memory, also for one person: the first
start needs more than the work after it. Single sign-on adds about 0.5 GB
while it is on. Drawing a large diagram (more than about 120 notes and lines)
takes some 200 MB more for a few seconds; with less than that free, it asks
you to try again later. 3D works on a server of any size, because it runs in
people's browsers; an agent that checks a slate or makes a file in 3D uses the
server, and needs those 2 GB.

## The same thing, with the settings most servers want

```sh
docker run -d --name slatebox --restart unless-stopped \
  -p 80:80 -p 443:443 \
  -e SLATEBOX_URL=https://boards.example.com \
  -v slatebox-data:/data ghcr.io/slatebox/slatebox
```

With an `https://` address, Slatebox obtains and renews its own certificate.
Point the DNS name at the host and let ports 80 and 443 through first.

## Settings

Every setting is optional and is given with `-e NAME=value`.

| Setting | What it does |
| --- | --- |
| `SLATEBOX_URL` | The address people type to reach this Slatebox. Default `http://localhost:7070`. Set it whenever the address is anything else, including another port. |
| `SLATEBOX_HTTPS` | `off` when your own proxy terminates HTTPS and forwards to port 7070. Otherwise an `https://` address turns on built-in HTTPS on ports 80 and 443. |
| `SLATEBOX_ACME_CA` | The ACME directory of your own certificate authority, when certificates should not come from Let's Encrypt. |
| `SLATEBOX_MAIL_URL` | An `smtp://` or `smtps://` URL, with the user name and password of your mail account. Turns on invitations, email verification and password mail. |
| `SLATEBOX_MAIL_FROM` | The sender of that mail, for example `Slatebox <boards@example.com>`: an address your mail service accepts. Needed unless the mail account's user name is itself an address, which is then used. |
| `SLATEBOX_AI_URL`, `SLATEBOX_AI_MODEL` | Any OpenAI-compatible endpoint and the model it serves, used for every AI feature: Ollama, llama.cpp, vLLM, LM Studio or a host provider. `SLATEBOX_AI_KEY` is then its bearer token, if it needs one. See [AI](#ai). |
| `SLATEBOX_AI_KEY` | Without `SLATEBOX_AI_URL`: a DeepInfra API key for the built-in AI. |
| `SLATEBOX_AI_CONFIG` | Any mix of AI, as JSON: several connections and which one each feature uses. See [AI](#ai). |
| `SLATEBOX_AI_OWN_PROVIDERS` | `off` keeps everyone on the AI set here. Default `on`: people and teams may connect their own models and keys in Profile, AI. |
| `SLATEBOX_AI_PRIVATE_ENDPOINTS` | `off` lets people and teams connect only models at public addresses, so they cannot use the server to reach other machines on your network. Default `on`: they may use your LAN or `host.docker.internal`. Your own connections are not affected. |
| `SLATEBOX_KEY_ENCRYPTION_KEY` | 32 random bytes in base64, made once with `openssl rand -base64 32`. Every AI and call key saved on this server (an administrator's in Admin, AI control, and people's and teams' own), and every integration app's client secret entered in Admin, AI control, Integration apps, is encrypted with it. Unset, the first start makes one and keeps it in the data volume (`/data/secrets/key-encryption.key`), and every later start reads it back; it is never replaced. Either way, keep the same key for the life of the server and store it with your backups, which do not contain it: with a different key, saved keys and client secrets cannot be read and are added again. It is never written to the log. |
| `SLATEBOX_SETTINGS` | A JSON object of further app settings, for example `{"daily":{"apiKey":"…"}}` to turn on calls, `{"connectors":{"off":true}}` to turn integrations off (below), `{"solids":{"on":false}}` to turn 3D off, or `{"slateVersions":false}` (`{"slateVersions":{"on":false}}` is the same) to keep no versions of slates by itself. While that is on, which it is unless you turn it off, earlier versions of a slate can hold deleted content for up to three days. |
| `SLATEBOX_UPDATES` | `auto` (default): Admin › Updates decides whether releases are applied by themselves. `notify`: admins are told about releases, nothing is applied by itself. `off`: no update request ever leaves this server. See [Updates](#updates). |
| `SLATEBOX_UPDATE_FEED` | Another update feed (a mirror): the address of its `update-feed/channels.json`. What it serves must still be signed by Slatebox. |
| `SLATEBOX_LIBRARY_SYNC` | `off`: never fetch from the public Slatebox library; Library › Get more lists only the copy in the image. Default `on`, which an administrator can still switch off in Admin › Library. See [The Slatebox library on your server](#the-slatebox-library-on-your-server). |
| `SLATEBOX_LIBRARY_ORIGIN` | Read another Slatebox server's public library catalog instead of `https://app.slatebox.com`, for example a mirror on your network. |
| `SLATEBOX_AUDIT_RETENTION_DAYS` | How many days the activity log (Team settings, Activity log) keeps its entries: a whole number of 30 or more, or `0` to keep them until you remove them. Default `365`. Older entries are removed by the database on their own; export the log to keep a copy. |
| `SLATEBOX_REVIEW_RETENTION_DAYS` | How many days signed-off diagram versions (Mark as reviewed) are kept, with their frozen JSON: a whole number of 730 (24 months) or more, or `0` to keep them until you remove them. Default `730`. A record never leaves before the records signed off before it: after you lower the number, a slate's new records stay as long as its last record; after you change `0` to a number, its new records are kept until you remove them too. |
| `SLATEBOX_TELEMETRY` | `0` (or `off`): this server never sends its anonymous install count. Default on: once a week it sends Slatebox the version, how it was started, the operating system and processor type, a random id it made for itself and how many people have an account as a range (1, 2-10, 11-50, 51+). Nothing else: no email, host name, address or slate. `DO_NOT_TRACK=1` turns it off too, and an administrator can turn it off in Admin › Registration. See [docs/install-telemetry.md](../docs/install-telemetry.md). |
| `SLATEBOX_INSTALL_METHOD` | How this container was started, for that count: `npx`, `docker` (default) or `compose`. The installer and the compose file set it. |
| `MONGO_URL`, `MONGO_OPLOG_URL` | Use a MongoDB you run elsewhere. The bundled database is then not started. Its database user needs `readWrite` on the app's database and the `getDefaultRWConcern` action on the cluster (a role on `admin` with `privileges: [{ resource: { cluster: true }, actions: ['getDefaultRWConcern'] }]`; the bundled database grants the same). Without that action live updates still arrive, but every live query logs `not authorized ... getDefaultRWConcern` and starts without a cut-off, so it replays changes its first read already holds. Give your MongoDB an open-file limit of 64000, the number the bundled database gets: at Docker's usual 1024 it stops with `Too many open files` while Slatebox starts (in Docker Compose, `ulimits: { nofile: 64000 }` on the MongoDB service). |
| `SLATEBOX_SSO` | `keycloak` turns on single sign-on with the Keycloak bundled in the image (off by default). People sign in with Entra ID, Okta, Google Workspace, SAML, OpenID Connect or LDAP through it. Keycloak's admin console is at `/auth/admin/` on the same address. |
| `SLATEBOX_SSO_ONLY` | `true`, with `SLATEBOX_SSO=keycloak`: single sign-on is the only way in, no passwords and no guests. |
| `SLATEBOX_SSO_ADMIN` | `closed`, with `SLATEBOX_SSO=keycloak`: Keycloak's admin console and master realm are not served on the published port (default `open`; with a tunnel, closed on the tunnel address and open only from this computer). |
| `SLATEBOX_SSO_ADMIN_PUBLIC` | `yes`, with a tunnel and `SLATEBOX_SSO_ADMIN=open`: also serve Keycloak's admin console on the public address. Left out, the tunnel never reaches it. |
| `SLATEBOX_SSO_DEFAULT_ROLE` | With `SLATEBOX_SSO=keycloak`: `member` (default), everyone single sign-on lets in joins the first team as a member; `none`, people join a team only when a team admin invites them. Invited people always join the team that invited them. |
| `SLATEBOX_SSO_DOMAINS` | With `SLATEBOX_SSO=keycloak`: comma-separated email domains, for example `example.com,example.org`. Single sign-on refuses any address outside them. |
| `SLATEBOX_TUNNEL_TOKEN` | A Cloudflare Tunnel connector token. The container's cloudflared connects out to Cloudflare with it, which ends HTTPS for the `https://` `SLATEBOX_URL`: no ports to open, no certificates. `npx slatebox install --team-address <name>` gets one for `https://<name>.slatebox.team`; a tunnel in your own Cloudflare account works the same way. Built-in HTTPS is off with it. The token is passed to cloudflared in a private file, never to the app, and never written to the log. |
| `SLATEBOX_MOBILE` | `on` or `off`: the Slatebox phone app. It needs an `https://` `SLATEBOX_URL` with a public name (never `http://` or localhost). Left out, a tunnel starts with phones on, and any other public https address lets an admin turn them on in Admin › Phones. `off` is final. Phones sign in on this server's own page; slates stay on this server and the app keeps a small offline copy. |
| `SLATEBOX_SIGNUP` | `invite` or `open`: who can make an account. `invite`: only people a team invites (plus single sign-on, as `SLATEBOX_SSO_DEFAULT_ROLE` says); no guests. Left out: `invite` with a tunnel, `open` otherwise. |
| `SLATEBOX_PICTURE_SEARCH` | `on`: people here can search for public domain and CC0 pictures from museums. `off`: nobody here can search for pictures and no search leaves this server; people still upload their own. Left out: no museums, and a search needs Google keys. See [Finding pictures](#finding-pictures). |
| `SLATEBOX_PRESENTATION_SOUND` | `off`: presentations on this server have no music and no sounds. Default `on`: people can add them, and a presentation is silent until somebody does. |
| `SLATEBOX_MUSIC_GOOGLE_KEY` | A Google AI key, used for music only. With `"music":{"on":true}` in `SLATEBOX_SETTINGS`, people can have music made from a description. Without it they choose from the pieces that come with Slatebox. See [Music and sounds](../docs/presentation-sound.md). |
| `SLATEBOX_START_TEXT_TALK` | `off`: words typed on the New slate page build a board at once. Left out: a person first talks the slate through with the agent, wherever this server has a model for it. Either way, everyone who can edit the slate can read the first message. |
| `SLATEBOX_SHARE_OF_VOICE` | `on`: Admin › Overview can ask your AI models how often they name Slatebox. Default `off`. See [Share of voice](../docs/share-of-voice.md). |
| `SLATEBOX_SHARE_OF_VOICE_WEB` | `off`, with `SLATEBOX_SHARE_OF_VOICE=on`: no question is asked with web search. |
| `SLATEBOX_LIBRARY_TOKEN` | A Slatebox Cloud API token (read only is enough), to copy the library's courses that need an account there. An administrator can add one in Admin › Library instead. |
| `SLATEBOX_CANVA_CLIENT_ID`, `SLATEBOX_CANVA_CLIENT_SECRET` | Your own Canva integration, both or neither. An administrator can enter them in Admin › AI control › Integration apps instead. See [Canva](../docs/canva.md). |
| `SLATEBOX_AWS_PRINCIPAL_ARN`, `SLATEBOX_AWS_ACCESS_KEY_ID`, `SLATEBOX_AWS_SECRET_ACCESS_KEY`, `SLATEBOX_AWS_TEMPLATE_URL` | The reader in your own AWS account, and the S3 address of the role template people create their stack from, for architecture slates drawn from AWS. See [AWS](../docs/infra-aws.md). |
| `SLATEBOX_CUTOUT_DIR` | The folder inside the container that holds the files for cutting out a photo, for example `/srv/slatebox/cutout`, mounted read only. It needs the design studio on. See [Cutting out photos](#cutting-out-photos). |
| `SLATEBOX_LINK_TOOLS` | `on`: the tools that make, list and turn off links anyone can open are on the lists of connected agents. Default `off`: an agent still reaches them through `exec`, the API and the CLI. See [Settings of shared links](../docs/shared-links.md#settings). |
| `SLATEBOX_REPO_MAP` | `on` turns on maps of public GitHub repositories at `/map`, for anyone who can open this server. Default `off`. Making one reads github.com from this server; with no internet access the page says so. `SLATEBOX_REPO_MAP_BLOCKED` names repositories (`owner/repo`) or owners with no map, separated by commas. See [docs/repo-maps.md](../docs/repo-maps.md). |

A misspelled setting, or one in lower case, stops the container with the list
of valid names, so a setting is never silently ignored.

## AI

Slatebox bundles no model. It uses whatever you connect, and you can mix them:
a model on this computer or your network, a host provider, or a cloud provider
with your key. Agent features turn on with the models you connect here, or with
people's own: people and teams may add their own keys too (Profile, AI), unless
`SLATEBOX_AI_OWN_PROVIDERS=off`. Their choice for a feature wins over yours.

One endpoint for everything:

```sh
docker run ... -e SLATEBOX_AI_URL=http://host.docker.internal:11434/v1 -e SLATEBOX_AI_MODEL=<model> ...
```

Inside the container, `localhost` is the container itself. A model server on
the Docker host is at `host.docker.internal`. Docker Desktop provides that
name; on Linux, add `--add-host=host.docker.internal:host-gateway`. On a Mac,
run the model server on the Mac itself, so it can use the Mac's GPU. Docker on
a Mac cannot.

A mix: a model on the host for conversation and drafts, and a cloud provider for
reading and making images:

```sh
-e SLATEBOX_AI_CONFIG='{
  "connections": {
    "desk":  { "type": "openai-compatible", "url": "http://host.docker.internal:11434/v1", "model": "<model>" },
    "cloud": { "type": "openai", "key": "<key>", "model": "<model>", "vision": true, "images": true }
  },
  "use": { "default": "desk", "vision": "cloud", "images": "cloud" }
}'
```

- **type:** `openai-compatible` (any host, with `url`), `openai`, `anthropic` or `deepinfra`.
- **use:** keys are `default`, `chat`, `generation`, `presentation`, `vision` and `images`. A value is a connection name, or `builtin` for the built-in AI (`SLATEBOX_AI_KEY`).
- **What a model can do:** `tools`, `vision` and `images` (`true` or `false`) say what it can do, where you know. An unset capability is tried. Making images needs `"images": true`.
- **Output length:** `maxTokens` caps each answer. The default is 16384.

The installer (`npx slatebox`) writes the same thing as a list, with each key in
a variable of its own, so keys stay in its secrets file:

```sh
-e SLATEBOX_AI_PROVIDERS='[
  { "id": "desk",  "kind": "openai-compatible", "baseUrl": "http://host.docker.internal:11434/v1", "model": "<model>" },
  { "id": "cloud", "kind": "openai-compatible", "baseUrl": "https://api.openai.com/v1", "model": "<model>", "keyEnv": "SLATEBOX_AI_KEY_CLOUD" }
]' -e SLATEBOX_AI_DEFAULT=desk -e SLATEBOX_AI_KEY_CLOUD
```

`SLATEBOX_AI_DEFAULT` names the provider every feature uses; with one provider
it is that one.

If a model can't do what a feature needs, the feature says so and asks for
another model. Slatebox never sends the request somewhere else instead. Keys go
only to the app's settings, never to the log. Slatebox never sends AI requests
to cloud metadata addresses. Requests may go to your network.

`docker exec slatebox slatebox ai check` tests each connection set here. It
reports whether the endpoint answers and accepts the key, whether it lists the
model, and whether the model calls tools. People test their own connections in
Profile, AI. An agent can set and test all of this through the API (`ai`,
`ai-set`, `ai-check`) with a token that has the `ai:settings` permission.

Your provider bills the account that issued its key; Slatebox charges nothing on
your own server.

## Integrations

Integrations are on in every install, free, with no key: people connect an
outside agent (any MCP server, such as GitHub, Linear or Hugging Face) or their
Google account once on the **Integrations** page, then invite it onto any slate.
The agent work they do runs on the AI connections set here (see [AI](#ai)).
Single sign-on with the bundled Keycloak is free too. Set
`SLATEBOX_SETTINGS='{"connectors":{"off":true}}'` to turn integrations off for
everyone on this server. **Admin tools** shows whether they are on.

Slack is built in too: create your own Slack app from the manifest in
**Admin › AI control › Integration apps › Slack**, install it to your workspace,
and enter three values there: its client id, client secret and signing secret.
Your own internal app is not held to Slack's limits for unlisted apps, so also set
`SLATEBOX_SETTINGS='{"connectors":{"slack":{"listed":true}}}'`. See
[docs/integrations.md](../docs/integrations.md#self-hosting-setting-up-slack).

This server also fetches the Community integrations Slatebox reviewed from
`app.slatebox.com` every six hours, so people here can pick them in the
gallery. To stop it, set
`SLATEBOX_SETTINGS='{"enterprise":{"cloudLibrary":false}}'`, or turn off
everything the library fetches with `SLATEBOX_LIBRARY_SYNC=off`.

## Finding pictures

People here can search for pictures to use on a slate: **More › Picture** on a note, the slate's
background, or "find a picture of a lighthouse" in Ask Slatebox. It is off until you turn it on with
`SLATEBOX_PICTURE_SEARCH=on`, and works with no key and no account with a picture service; the person
has to be signed in here. While it is off, a picture search needs Google keys and is Google's alone.
The pictures are public domain or CC0, from the Art Institute of Chicago, the Cleveland Museum of Art
and The Metropolitan Museum of Art: free to use, also commercially. The museums free the work itself;
people and brands shown in it may have rights of their own. A picture is copied into this server when
someone picks it, and its credit and license stay on the note and inside the picture file.

- This server asks the collections, over outbound https, only when someone searches or picks a
  picture. It sends the search words and nothing about the person or this server (three words at most; the collections see
  that Slatebox is asking, and this server's own address). People's browsers never reach a collection.
  What Openverse and The Met answered is kept in this server's database for ten minutes, under a hash
  of the words, with nothing about who searched.
- The collections hold art, objects and older photographs, described in English. For present-day
  photographs, make a free application at [Openverse](https://api.openverse.org) and put its two
  values in `SLATEBOX_SETTINGS='{"pictureSearch":{"openverse":{"clientId":"…","clientSecret":"…"}}}'`.
  Its photographs then come first and the museums after them. Openverse limits how many searches an
  application may make; when little is left, this server searches the museums alone for a while.
- Openverse does not check the licenses its photographs are listed under, so look at the page a
  photograph is from before you rely on one.
- Student accounts have no picture or icon search, and class slates have none for students and guests.
- When someone with an account asks Ask Slatebox for a drawing with pictures, up to six of its notes
  get one from the museums. So does a presentation, when they ask for pictures in it ("a presentation about
  foxes, with pictures"). `SLATEBOX_SETTINGS='{"pictureSearch":{"presentations":true}}'` lets every presentation
  they make have some, asked for or not. Student accounts don't have this.
- Museums have few everyday things. With `SLATEBOX_SETTINGS='{"pictureSearch":{"wikipedia":true}}'` those
  drawings and presentations take the first picture of the thing's own Wikipedia article, if it is public domain,
  CC0 or CC BY and described in English, with its author and license kept on the note and in the file. CC BY
  asks that the author stays named wherever the picture is shown, so a small note under the drawing says it. Articles about people, the body, illness, violence, sex,
  drugs, flags, parties and companies give none. Only the word goes out, from this server.
- Agents that use the API or MCP do not use these collections unless you turn them on for them.
  Until then such an agent has no picture search here, and presentations it makes come without found
  pictures (with Google keys they search Google, until Google
  ends it on January 1, 2027). To turn the collections on for them, set
  `SLATEBOX_SETTINGS='{"pictureSearch":{"studentsAndAgents":true}}'`. In all these cases they give
  only pictures their museum has labeled with something plain, such as animals, plants, landscapes, buildings,
  maps, vehicles or food. Pictures of people, sculpture, religion and myth are held back, and many
  everyday words find nothing.
- For everyone, pictures are held back by what the museums say of them: subject tags, kinds of work,
  titles and descriptions that name nudity, bathing, gore, death or hate, and photographs that name a
  child, a class or a playground. An Openverse photograph with no tags is held too. A print, drawing
  or painting that names a child is shown only when the museum also says what the child is wearing. An age under 18 in a title, a label,
  a tag or the short text for a picture names a child, wherever it stands ("at five", "aged V",
  "6 ans"), and so does any number under 18 in the title of a portrait that is not a date, a count or
  a number of a thing. "Little" with a first name does too. An age in hours, days, weeks or months is
  a baby, which is never shown. Sculpture and figure studies come up only for searches that ask for
  them, such as "marble bust".
- That filter reads words, not pictures, so it can miss one. It does not read ages in a museum's
  longer description, which are often the artist's, nor a bare number after a trade ("Dancer, 14", "A
  Maid of Sixteen"), nor ages in languages other than English, French,
  German, Italian, Spanish, Portuguese, Dutch and Latin. It also holds some harmless works: a photograph
  of a quilting party, "The Little Pig Herd", a set of prints called "Twelve Months". Look at a
  picture before you show it to a class.
- The Art Institute of Chicago asks for a contact address with requests. Put one of yours in
  `SLATEBOX_SETTINGS='{"pictureSearch":{"contact":"…"}}'` if you want them to write to you before
  they limit this server. Only the Art Institute receives it. Without one it is given Slatebox's own,
  info@slatebox.com.
- A person can have up to 60 found pictures a day, in all.
- To turn every picture search off, Google's too, set `SLATEBOX_PICTURE_SEARCH=off`.

## Photos from people without an account

Someone who can edit a slate can make a link where anyone adds photos for it from their phone: a
wedding, a class trip, a site visit. It is off. To turn it on, set
`SLATEBOX_SETTINGS='{"design":{"on":true,"photoLinks":{"on":true}}}'`. The first `on` is the design
studio, still being built, which the link is part of.

- The page shows the slate's name and nothing else of it. Photos wait beside the slate until someone
  who can edit it puts them on it or removes them. Removing one deletes its file at once.
- A person can add 30 photos a day, a link takes 300 in all and 100 an hour, and one network address
  120 a day. A link stops by itself after 30 days. Change the numbers beside
  the second `on`: `perPersonDay`, `perLink`, `perLinkHour`, `perAddressDay` and `days`.
- Every page has **Report this link**. When three people have reported it, the link stops, and only an
  editor of the slate can start a new one. One network address counts once, so nobody can stop a link
  alone; reports from an address this server cannot tell, such as one on your own network, count as one
  between them. Each report that counts is one line in this server's log.
- A photo's location is removed before it is kept. The address someone sends from is kept only as a
  hash: one that changes every day, for the limit, and one with each report, which goes with the link.
- Whoever has the link can add photos, so send it only to people you want photos from. You decide what
  is kept on your server: nothing checks what a photo shows.

## Cutting out photos

**Cut out** takes a photo's background away, in the person's own browser. It is part of the design
studio, and it needs files that are not in the image: about 160 MB on the server (2026-12-27). Without
`SLATEBOX_CUTOUT_DIR`, cut out is not offered, and nothing is ever downloaded for it by itself.

1. Get the files once, on any computer with the Slatebox source and Node.js:
   `node scripts/cutout-files.mjs ./cutout --models <where the two model files are>`. The script
   checks every file against its checksum. The two model files are not on npm or in git:
   `scripts/cutout-model/export.py` makes them from the published model, and `--models` (or
   `SLATEBOX_CUTOUT_MODELS`, on that computer) says where they are. The browser's runtime comes from
   npm and the licenses from GitHub. See [Cut out a photo](../docs/cut-out.md).
2. Copy the folder to the server and start the container with it, read only, and with the studio on:
   `-v /srv/slatebox/cutout:/srv/slatebox/cutout:ro -e SLATEBOX_CUTOUT_DIR=/srv/slatebox/cutout
   -e SLATEBOX_SETTINGS='{"design":{"on":true}}'`. The container does not run as root, so every file must be
   readable by every user (mode 644), and the folder must be open to every user (mode 755).

If the folder is empty, or a file is not whole or not readable, the card says so and the server's log names
the files and why.
`node scripts/cutout-files.mjs <folder> --check` tells you too.

The server hands the files to browsers itself. A person's browser downloads 61 MB once (54 MB without
a graphics card; 66 MB where Slatebox is on a plain http address), after it has said so, and never asks
another site for anything.

## The Slatebox library on your server

Every smart component, slate, presentation and course in the public Slatebox
library can be copied into this server. Open **Library › Get more from the
Slatebox library**, pick an item and press **Copy into my install**: it becomes
your own copy here (a course becomes a project of yours, ready to take or
change), with its author and license (CC BY, CC BY-SA or CC0) kept on it.
Embedded videos stay links to where they are published.

- Built-in items are already here. The image also carries a snapshot of the
  library, so the list works with no internet access at all.
- While getting more is on, the list comes live from `app.slatebox.com`, only
  when someone opens it or copies an item. No timer runs, and nothing that
  names your server or its people is sent: only the item asked for.
- To turn it off, switch it off in **Admin › Library**, or set
  `SLATEBOX_LIBRARY_SYNC=off` (which an administrator can't switch back on).
  Off, only the snapshot is listed, and the integration cards below are not
  fetched either.
- **Upload a package** (Library › Mine) brings in a `.slatebox.json` file
  someone downloaded from another server with **Download package**.
- A course finished here earns a badge this server issues and signs with its
  own identity (`did:web:<your host>`). Without a signing key it records the
  completion instead of a badge. See [docs/library-package.md](../docs/library-package.md).

## Passkeys

People can sign in with a passkey (their fingerprint, face, PIN or screen
lock) instead of a password: they add one in Profile › Sign-in, choose
**Sign in with a passkey** on the sign-in page, or create an account with
only an email and a passkey. Nothing to turn on.

- A passkey belongs to this server's address, the host of `SLATEBOX_URL`
  (for example `boards.example.com` or `<name>.slatebox.team`). It needs an
  `https://` address, or `http://localhost`. On a plain `http://` address or an
  IP address, passkeys are off and people use passwords.
- After you change the address, or move to or from Slatebox Cloud, passkeys
  made for the old address no longer work there. People sign in with
  **Email me a sign-in link** (or their password) and add a new passkey.
- With `SLATEBOX_SSO=keycloak`, accounts that sign in with single sign-on
  keep signing in that way, and their passkeys are removed when they are
  linked. With `SLATEBOX_SSO_ONLY=true`, passkeys are off: single sign-on is
  the only way in.
- Lost a device? The sign-in link by email still works, and an account can
  hold several passkeys and a password.
- A passkey added before the account's email address was confirmed is removed
  when someone resets the password or opens an emailed sign-in link. That
  keeps a person who saved an account with someone else's address from
  keeping a way in once the real owner takes it over.

## Continue with Google, GitHub or Microsoft

People can sign in with their Google, GitHub or Microsoft account. Each one is
off until you register an OAuth app with that provider and enter it in
**Admin › Sign-in providers**; its button then shows on the sign-in page, in
Save your work, and in the account menu. Nothing shows for a provider that is
not set up.

- Register this redirect address with the provider (the page shows it to copy):
  `<SLATEBOX_URL>/_oauth/google`, `/_oauth/github` or `/_oauth/microsoft`.
  Google needs the `openid`, `email` and `profile` scopes; GitHub an OAuth App
  (one callback address per app); Microsoft an app registration for any
  organization's accounts and personal accounts, with the optional ID token
  claims `email` and `xms_edov`.
- The client secret is stored encrypted with this server's key-encryption key.
  Instead of the page, you can set them in the settings:
  `SLATEBOX_SETTINGS='{"signInProviders":{"github":{"clientId":"…","secret":"…"}}}'`
  (`google`, `github`, `microsoft`; `loginStyle` `auto`, `popup` or `redirect`).
  What is entered on the page wins.
- A provider signs a person in to the account with the same email address only
  when the provider verified the address, and only when this server verified it
  too (an emailed sign-in link does). Google counts only a Gmail address or one
  in the person's own Google Workspace domain. Otherwise that person signs in
  with a password or an emailed link. A provider's address that no account has
  makes a new account, unless `SLATEBOX_SIGNUP=invite`. A guest who signs in
  keeps their slates.
- Anyone signed in can connect a provider to their own account in
  **Profile › Sign-in › Connected sign-ins**, whatever email address it uses,
  and remove it again (never their last way in). Changing this asks them to
  confirm it's them when they signed in more than 15 minutes ago. A provider
  account already on another account is refused, unless that other account is
  an empty one it made by mistake: then they may remove the empty one.
- With `SLATEBOX_SSO_ONLY=true` the providers are off. A team that requires
  single sign-on for its domain keeps its members on single sign-on.

## Move to Slatebox Cloud

**Do more**, in the app's header, offers two buttons: **Upgrade this server**
for everyone on it, or **Move your team** to Slatebox Cloud; each is set up in
the app, and the move starts only once that is done.

This server's administrator sees **Move to Cloud** in the app's header. It
moves your team to Slatebox Cloud: it signs this server in to
Slatebox Cloud for an hour (approve a code in any browser, your phone
included), sends your team's slates, people, team settings, brand kit and files
there server to server, compares what arrived with what was sent, and makes it
live when you say so. This server needs outbound https to `app.slatebox.com`
for it. This server keeps its copy; you can show everyone here a banner
pointing to Slatebox Cloud.

To move the team to another server of your own, use **Team settings › Export
your team** here and **Admin tools › Import a team export** there. Update the
server you move to first: an older one leaves cut-out photos pointing at this
server.

## Slatebox Cloud Connect (not yet available)

The other path keeps this server where it is: pair it with a team on Slatebox
Cloud, and its people connect vendor accounts through Slatebox's own reviewed
apps, and use Live listening and the agent's models with no keys to manage,
through that team. Your own apps and keys stay free and keep working. It is
off unless `settings.public.selfhost.cloudConnect` is `true`, or an
administrator chooses **Upgrade this server** or **Move your team** (they pair
the server first); then an administrator pairs the server in
**Admin › Slatebox Cloud Connect**. It needs
`SLATEBOX_KEY_ENCRYPTION_KEY` and outbound https to `app.slatebox.com`; it works
behind NAT. The only request Slatebox Cloud makes to this server is a one-time
check of a public address (`/.well-known/slatebox-connect`), and nothing
depends on it. What passes through Slatebox
Cloud, and how to end it from either side: [docs/cloud-connect.md](../docs/cloud-connect.md).

## Everyday commands

```sh
docker logs slatebox                                           # what is happening
docker exec slatebox slatebox backup > slatebox-backup.gz      # back up while running
docker exec -i slatebox slatebox restore < slatebox-backup.gz  # restore a backup
docker exec slatebox slatebox setup-link                       # before the first admin exists: the one-time setup link
docker exec slatebox slatebox password-link person@example.com # a one-time link to set a new password
docker exec slatebox slatebox sso                              # with SLATEBOX_SSO=keycloak: admin console, issuer, SCIM
docker exec slatebox slatebox sso admin-password               # Keycloak's first admin password (never in the log)
docker exec slatebox slatebox sso events 50                    # recent sign-in events
docker exec slatebox slatebox sso sessions                     # the last session check (at most 500 accounts per pass)
docker exec slatebox slatebox ai check                         # test the AI connections set here
```

Single sign-on is described in <https://docs.slatebox.com/installation/single-sign-on/>.

Without mail, `password-link` is how someone who forgot their password gets
back in: give them the link it prints. It works once and expires in three days.

To keep the data in a folder on a Linux host instead of a volume, run the
container as the folder's owner, for example after `mkdir -p ~/slatebox-data`:
`--user "$(id -u):$(id -g)" -v ~/slatebox-data:/data`. If the container cannot
write to `/data`, its log names the owner to use.

To upgrade, pull the newer image, remove the container and run your `docker
run` command again. The volume keeps your data:

```sh
docker pull ghcr.io/slatebox/slatebox
docker rm -f slatebox
docker run -d --name slatebox -p 7070:7070 -v slatebox-data:/data ghcr.io/slatebox/slatebox
```

## Updates

Slatebox checks GitHub for new releases every 6 hours and shows them to server
admins in **Admin › Updates**: the release notes, a "Signature verified" mark,
and an **Update now** button. There an admin also chooses whether updates are
applied by themselves, on which days and at what time (in their own time zone),
how many days to wait after a release, and the stable or preview channel. Major
releases always need an admin's approval first.

The update itself is done by a small host updater, not by Slatebox: `npx
slatebox install` sets it up. Every five minutes it asks the container what to
do. When there is an update, it checks the release's signature itself, takes a
backup, starts the new version and checks its health; if the new version is not
healthy, the previous one and its data are put back. Only a release signed by
Slatebox, pulled by its digest, is ever installed. If the server restarts in the
middle of an update, the next run puts the previous version back by itself.

An install from before automatic updates (an image older than 2.1.0) gets them
in two steps, on the computer that installed it:

```sh
npx slatebox@latest upgrade          # to an image with automatic updates; this sets up the host updater too
npx slatebox updates auto on         # or turn on "Apply updates automatically" in Admin › Updates
```

The second step is needed because a server that already had data before it
gained the updater only tells admins about releases until someone turns
applying on. `npx slatebox updates enable` puts the host updater back after
`npx slatebox updates disable`; it needs an image from 2.1.0 on.

The host updater needs Docker Engine (rootful or rootless) on the same computer:
on Podman, or a Docker reached over TCP or SSH, `updates enable` says so and you
update with `npx slatebox upgrade`.

```sh
npx slatebox updates                 # the version, what is available, what happens next
npx slatebox updates apply           # update now
npx slatebox updates auto off        # tell me about releases, never apply them by themselves
npx slatebox updates disable         # remove the host updater
docker exec slatebox slatebox updates status
```

`SLATEBOX_UPDATES=notify` never applies updates by itself; `SLATEBOX_UPDATES=off`
makes no update request at all (for a server without internet access, keep
using `npx slatebox upgrade --image-archive`). On Kubernetes there is no host
updater: Admin › Updates shows the exact upgrade command for each release
(`npx slatebox upgrade --name <install> --to <image>@sha256:...`). Each image is signed with cosign:

```sh
cosign verify ghcr.io/slatebox/slatebox:<version> \
  --certificate-identity-regexp 'https://github.com/Slatebox/slatebox/.github/workflows/selfhost-image.yml@refs/tags/v.*' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
```

## Build the image from source

You need Git, Docker, and checkouts of three repositories: this one,
SlateboxJS, and the Slatebox collaboration relay
(<https://github.com/Slatebox/y-websocket>).

```sh
./build-image.sh /path/to/slateboxjs /path/to/y-websocket
```

The script builds from committed files only and prints the image name and the
command to run it. The image is labeled with the three source revisions. It
targets the Docker host's own architecture; set `TARGET_PLATFORM=linux/amd64`
or `linux/arm64` to choose, or `TARGET_PLATFORM=linux/amd64,linux/arm64` for
one tag that holds both (this needs Docker's containerd image store; the
platform that is not the host's is built under emulation and takes much
longer). The Meteor build needs about 4 GB of memory.

## Test an image

The tests start real containers on ports 17000 to 17999 and remove everything
they create. They need Node 22 or newer, Docker, Chrome, and a checkout that
has `@playwright/test` installed (SlateboxJS does). Run them from this
directory:

```sh
SLATEBOX_IMAGE=<image name> PLAYWRIGHT_FROM=/path/to/slateboxjs/package.json \
  node --test --test-concurrency=1 tests/
```

`tests/configure.test.mjs` runs only this checkout's start-up step inside the
image, in seconds, so a change to the settings can be checked without
rebuilding the image.

They cover the image's contents (identity, licenses, no settings or keys),
the first start, restart, stop, a crashed process, upgrade, backup and
restore, every setting, two browsers editing one slate, and a log that
carries none of what people wrote. Outside services
are replaced by local stand-ins: a mail sink, an OpenAI-compatible endpoint,
a second MongoDB, a proxy in front, and Let's Encrypt's Pebble test server
as the certificate authority. To also search the image for the values in
settings files kept outside this checkout, list their folders in
`SLATEBOX_SETTINGS_DIRS`, separated by colons.

## What is inside, and its licenses

The Slatebox app, the SlateboxJS engine and the collaboration relay are MIT
licensed. The image also contains third-party programs under their own
licenses, most notably MongoDB Community Server under the Server Side Public
License (SSPL), which is not an MIT-style license. The image as a whole is
therefore not MIT. The full list and every license text are in the image:

```sh
docker run --rm --entrypoint cat ghcr.io/slatebox/slatebox /opt/slatebox/licenses/NOTICE.md
```

[DESIGN.md](DESIGN.md) explains how the container is put together.
