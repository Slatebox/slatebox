# Maps of public GitHub repositories (/map)

Anyone can paste a public GitHub repository at `/map`, or open `/map/<owner>/<repo>`, and see its architecture as a
map: no account, no GitHub App, nothing to install. **Edit a copy** turns the map into an ordinary slate, for a guest
too. It is part of the MIT code and needs no license.

Maps are **off** until whoever runs the server turns them on: `SLATEBOX_REPO_MAP=on` in the environment, or
`repoMap.on: true` in the settings. Making a map reads github.com from your server, for anyone who can open its address.
While they are off, `/map` answers 404 "Maps are turned off", nothing is read, and
no page of Slatebox links to it. (A slate somebody copied from a map keeps the link in its last note.)

| Address | What it is |
| --- | --- |
| `/map` | The box to paste into, and a few examples |
| `/map/<owner>/<repo>` | The map. The address is the same as on GitHub |
| `/map/<owner>/<repo>/embed` | The map alone, for a frame on another page. `?theme=light` or `?theme=dark` fixes the theme |
| `/map/<owner>/<repo>/badge.svg` | The README badge |
| `/map/<owner>/<repo>/og.png` | The picture a shared link shows, 1200 by 630 |
| `/map/<owner>/<repo>/copy` | Makes the copy and opens it |

## The badge

Every map's page has the Markdown to copy:

```markdown
[![Architecture map · Slatebox](https://app.slatebox.com/map/owner/repo/badge.svg)](https://app.slatebox.com/map/owner/repo)
```

The badge is one constant picture, so it reads nothing, and a browser keeps it for an hour.

## What is drawn

Rules read the source. No model is called, so a map costs no agent use and the same commit always gives the same map.

- **Parts** are packages, folders and modules, named as the repository names them. Files that sit beside a folder's parts are "django (other files)", or go by the one file that starts the program.
- **Which parts** are drawn is by how much of the code they are and how much of the rest uses them. A folder the repository's own guide describes counts for more; one whose name says it only checks, builds, benchmarks or releases counts for less. Loose files that much of the code is, or leans on, are parts of their own.
- **What a part is** is said only in the repository's own words: its package or crate description, the first sentence of its README, a module or package comment, the docstring of the class a Python file is named for, a Kconfig menu, MAINTAINERS, or the folder's line in a guide such as AGENTS.md or CONTRIBUTING.md. The words link to the file and line they were read from. Where there is no good source there is no line: the box shows its kind or language and its size. The words are on the box where they can be read there, and always on its card.
- **What a part does** (its shape, color and icon) needs something that shows it: its name, its own words, or what several of its files import. The card says which. A part nothing speaks for is drawn as a plain, quiet library.
- **The main path**, numbered and in amber, is shown only where the source proves all of it: a program's own first line (or a web framework's controllers), steps that are among the strongest uses of the part before them, and one database the last part has a client for. In a folder of several programs it starts at the one named for the next step, or the one that uses it clearly most. Anything short of that, or two answers that fit about as well, and there is no path. Most repositories (libraries, frameworks, editors, tools) have none. The limits are `STRONG` in `imports/api/common/repo-map/story.mjs`, the same for every repository.
- **Nothing that looks like a key, a password or a connection string** is said, whichever file it is in (`secrets.mjs`): words that hold one are left out whole.
- **Where a part starts** is the file its Dockerfile, Procfile or start script names, else the one that is named as a start (`main`, a server, the folder's own name). A client, a conversion script or a template is never said to be the start, and where several fit, the card says "A program starts here" or nothing.
- **A database** "keeps its data in" one only when a framework's setting names it alone, or several files of the part have a client for it and for no other about as much. Otherwise the line says "uses".
- **The evidence** of a part is what starts it and the file the rest of the repository uses most, each with its reason.
- **A small library's foundations** (up to three outside packages) are drawn when enough of its files import them, with
  the import as evidence. A larger repository shows only databases and services.
- **A workspace that is the program**, with most of the files in its packages, is opened; a folder of a thousand add-ons
  stays one box.
- **Packages in a small folder** (`packages`, `crates`) stand in its place when the guide describes two or more of them.
- **A service run from an image** is drawn when the compose file or the Kubernetes files run it and its own settings name a database on the map, up to four of them. It is not drawn when its image, or a path in its command, goes by the name of something in the repository: it may be that part. Its card says that it runs from an image, never where its code is. Its words are the comment right above it in the compose file, when that is a plain sentence about it and no setting, heading or instruction.
- **Lines** follow imports (and, in languages where a package needs no import, the types used), addresses in compose and Kubernetes files, and database or service clients. Only the strongest are drawn, and a line's count is of places in the part it leaves from. A C# file's types are looked for only in the projects its own refers to.
- **Databases and services** come from what the code imports and what compose and Kubernetes files run. In a Meteor app only code that runs on the server counts for MongoDB: in the browser `meteor/mongo` is a copy the server fills. An app that does not name its start is read as Meteor loads it, and a `ui` folder there is the browser's. In a repository of more than 200 code files, a service that only one file calls is not drawn.
- Each box and line keeps the file and line that show it, and links there on GitHub at the mapped commit.
- Tests, examples, build tools, generated files and copied-in code are left out, and the page says so. A `tools` folder beside a program's own code is part of the program, and so is a `build` folder within `src`.
- When little is found, the page says that and shows what there is.

Languages read: JavaScript and TypeScript, Python, Go, Java, Kotlin, Scala, C#, Rust, Ruby, PHP, C and C++, Swift, Elixir and Dart. Manifests: npm, Go, Cargo, Maven, Gradle, .NET, Python, Composer, Compose and Kubernetes.

## How it reads a repository

With git's own protocol, as `git clone` does, but only the newest commit's list of files and then the few thousand files
a map needs. It uses none of GitHub's API quota (60 calls an hour for an address with no account). Measured on
2026-12-18, the tarball of `supabase/supabase` was 711 MB and took 66 s; this read takes about 2 s.

- Only `https://github.com/<owner>/<repo>.git/git-upload-pack` is ever asked. Both names must follow GitHub's own rules, and a redirect is followed only to another repository on github.com (a renamed one).
- It runs in a process of its own, one at a time on a server, with a limit on its memory, none of the server's environment, no files and no other programs (Node's permission model), and a hard end at 32 seconds (and 45 of processor time, which the system itself holds it to). Where the container says how much memory it has, a reading is not started without 384 MB to spare, and ends if less than 128 MB is left. A visitor whose server has no room for two minutes is told so, and the log says it (`[repo-map] no memory for a reading`). Nothing of the repository is run or written to disk.
- What a repository can make long is capped, each cap several times what the largest repositories tried need: 4,000 imports of one file and 300,000 in all, 4,000,000 names looked up, 100,000 types declared, 2,000 dependencies of one manifest (400 in a JSON one) and 300,000 in all, 200 projects that one project refers to and 300 that it reaches through them (`GRAPH_LIMITS` in `imports/api/common/repo-map/graph.mjs`, `MANIFEST_LIMITS` in `manifests.mjs`). Past a cap the map claims less, never a guess, and says that some of the repository is missing.
- A connection that GitHub turns away before any answer is tried again once, within the same time limit. A reading that GitHub refuses part way is thrown away, never kept as half a map.
- Limits: 150,000 files listed, 24 MB of folder lists, 40 MB of contents, 1 MB for one file, 180 MB unpacked.
- One map is kept for each repository, for its newest commit. A visit stores nothing. Six hours after the last check, a visit asks GitHub whether the repository is still there and has a new commit, and waits a moment for the answer; **Check for a newer commit** on the page asks after ten minutes. A map nobody opens is deleted after 21 days.
- A repository that is deleted, closed by GitHub or made private loses its map at the next check, and no map is shown past three days without an answer from GitHub.

## How often it asks GitHub

GitHub counts requests with no account by address, and publishes no number for git. On 2026-12-18 about a hundred new
maps in half an hour were enough for it to turn about half of new connections away. A cluster leaves by a few
addresses, so everything here is counted for all servers together, in the database (`server/repo-map/pace.mjs`):

- At most `perHour` readings an hour (60), five of them at once after a quiet time. Past that a repository gets a place in a line, kept for whoever asks for it, and the page says how long. A wait of more than 15 minutes is not offered: the page says the line is full.
- When GitHub refuses (429, 403 with a time to wait, or a connection turned away twice), no server asks for two minutes, and twice as long each time it happens again, up to two hours. A time GitHub names is kept to. Maps already made stay open.
- One reading makes about three connections, not seven: it keeps to two and uses them again.
- Looks for changes and maps made ahead of time (`prepare`) happen only while nobody is in the line.
- `perAddressHour` and `perAddressDay` hold one visitor. An IPv6 address counts by its /64. An address that is a proxy's is not counted as a visitor's: behind Cloudflare that needs `HTTP_FORWARDED_COUNT` and an ingress that passes X-Forwarded-For on (`server/metering/README.md`).

GitHub's terms that apply (read 2026-12-18): the [Acceptable Use Policies](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies),
section 4 (no undue burden on its servers through automated means), section 7 (what scraping is, and no spam or sale of personal
information from it) and section 9 (excessive use), and the [Terms of Service](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service),
section D.5 (what a public repository lets others do). Its [changelog of 2025-05-08](https://github.blog/changelog/2025-05-08-updated-rate-limits-for-unauthenticated-requests/)
says that the limits for requests with no account cover clones over HTTPS.

After changing the code in `web/app/server/repo-map/worker.mjs` or anything it imports, run
`node scripts/repo-map-worker.mjs --write` and commit the bundle it makes (`test:repo-maps` checks it).

## Settings

In the server's settings (never under `public`):

```json
"repoMap": {
  "on": true,
  "blocked": ["owner/repo", "another-owner"],
  "contactUrl": "https://example.com/contact",
  "limits": { "perAddressHour": 10, "perAddressDay": 30, "perHour": 60, "perDay": 1000 },
  "prepare": ["owner/repo"]
}
```

| Setting | What it does |
| --- | --- |
| `on` | Off until it is `true`, on Slatebox Cloud and where you host Slatebox yourself. `SLATEBOX_REPO_MAP=on` or `off` in the environment wins |
| `blocked` | Repositories, or whole owners, with no map. `SLATEBOX_REPO_MAP_BLOCKED` adds more, separated by commas |
| `contactUrl` | Where "Ask for its removal" goes. Without it, Slatebox Cloud uses its contact page and a self-hosted server asks people to speak to whoever runs it |
| `limits` | New maps one address may have made in an hour and a day, and all addresses together in an hour and a day. Opening a map that is already made is not counted |
| `prepare` | Repositories whose maps are made ahead of time, one at a time in quiet moments: `true` for a built-in list of well-known ones, `false` for none, or a list of your own. On on Slatebox Cloud, off where you host Slatebox yourself |

A server with no way to reach github.com says so on the page, and nothing else is affected.

## Taking a repository out

A map is made from public source, and each page says that the repository's owners did not make or endorse it. An owner
who wants theirs taken out uses **Ask for its removal** on the map's page. To do it, an
administrator adds `owner/repo` (or `owner`, for all of them) under **Maps of GitHub repositories** in Admin. It holds on every server from the next request: the map, its
picture, its embed and its badge answer 404, no new copy can be made, and what was kept is deleted. (`blocked` in the
settings does the same from the next start.) No cache in front of the servers keeps a page, a picture or a badge; a browser or a
site that already showed the picture may keep it for longer, and GitHub's own proxy keeps a badge, which names nothing,
for about an hour. Copies people made as their own slates stay theirs.

## Before turning it on for many people

- The ingress passes the visitor's address (above); otherwise only the limits for everyone hold.
- The servers leave by addresses nothing important shares: a pause from GitHub would also meet any other unauthenticated git or web reading from them.
- It has run with `prepare` for a day, so the well-known maps are there, and the log shows no refusals.

## What is counted

On Slatebox Cloud only, by the day, in the same counters as the rest (Admin › Growth), never with the repository's name
or an address: `map-view` (a page or an embed), `map-made`, `map-copy` and `map-badge`. A browser that sends Do Not
Track or Global Privacy Control is not counted. GitHub's picture proxy keeps a badge for its readers, so `map-badge`
shows that badges are in use, not how many people saw one.
