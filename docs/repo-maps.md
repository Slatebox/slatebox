# Maps of public GitHub repositories (/map)

Anyone can paste a public GitHub repository at `/map`, or open `/map/<owner>/<repo>`, and see its architecture as a
map: no account, no GitHub App, nothing to install. **Edit a copy** turns the map into an ordinary slate, for a guest
too. It is part of the MIT code and needs no license.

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

The badge is one constant picture, so it reads nothing and is cached for six hours.

## What is drawn

Rules read the source. No model is called, so a map costs no agent use and the same commit always gives the same map.

- **Parts** are packages, folders and modules, named as the repository names them. Files that sit beside a folder's parts are "django (other files)", or go by the one file that starts the program.
- **What a part is** is said only in the repository's own words: its package or crate description, the first sentence of its README, a module or package comment, a Kconfig menu, MAINTAINERS, or the folder's line in a guide such as AGENTS.md or CONTRIBUTING.md. The words link to the file and line they were read from. Where there is no good source there is no line: the box shows its kind or language and its size. The words are on the box where they can be read there, and always on its card.
- **What a part does** (its shape, color and icon) needs something that shows it: its name, its own words, or what several of its files import. The card says which. A part nothing speaks for is drawn as a plain, quiet library.
- **The main path**, numbered and in amber, goes from where a program starts through what it uses most to its data store. It is worked out from the same lines, and left out where nothing shows a start.
- **The evidence** of a part is what starts it and the file the rest of the repository uses most, each with its reason.
- **Lines** follow imports (and, in languages where a package needs no import, the types used), addresses in compose and Kubernetes files, and database or service clients. Only the strongest are drawn.
- **Databases and services** come from what the code imports and what compose and Kubernetes files run.
- Each box and line keeps the file and line that show it, and links there on GitHub at the mapped commit.
- Tests, examples, generated files and copied-in code are left out, and the page says so.
- When little is found, the page says that and shows what there is.

Languages read: JavaScript and TypeScript, Python, Go, Java, Kotlin, Scala, C#, Rust, Ruby, PHP, C and C++, Swift, Elixir and Dart. Manifests: npm, Go, Cargo, Maven, Gradle, .NET, Python, Composer, Compose and Kubernetes.

## How it reads a repository

With git's own protocol, as `git clone` does, but only the newest commit's list of files and then the few thousand files
a map needs. It uses none of GitHub's API quota (60 calls an hour for an address with no account). Measured on
2026-12-18, the tarball of `supabase/supabase` was 711 MB and took 66 s; this read takes about 2 s.

- Only `https://github.com/<owner>/<repo>.git/git-upload-pack` is ever asked. Both names must follow GitHub's own rules, and a redirect is followed only to another repository on github.com (a renamed one).
- It runs in a thread of its own, with a memory limit, none of the server's environment, and a hard end at 32 seconds. Nothing of the repository is run or written to disk.
- A connection that GitHub turns away before any answer is tried again, at most twice and within the same time limit.
- Limits: 150,000 files listed, 24 MB of folder lists, 60 MB of contents, 1 MB for one file, 220 MB unpacked.
- One map is kept for each repository, for its newest commit. A visit stores nothing. Ten minutes after the last check, a visit asks GitHub behind the page whether there is a new commit. A map nobody opens is deleted after 21 days.
- A repository that is deleted or made private loses its map at the next check, and no map is shown past seven days without an answer from GitHub.

After changing the code in `web/app/server/repo-map/worker.mjs` or anything it imports, run
`node scripts/repo-map-worker.mjs --write` and commit the bundle it makes (`test:repo-maps` checks it).

## Settings

In the server's settings (never under `public`):

```json
"repoMap": {
  "on": true,
  "blocked": ["owner/repo", "another-owner"],
  "contactUrl": "https://example.com/contact",
  "limits": { "perAddressHour": 30, "perAddressDay": 120, "perMinute": 60, "perDay": 5000 }
}
```

| Setting | What it does |
| --- | --- |
| `on` | Off on Slatebox Cloud until it is `true`. On where you host Slatebox yourself until it is `false`. `SLATEBOX_REPO_MAP=on` or `off` in the environment wins |
| `blocked` | Repositories, or whole owners, with no map. `SLATEBOX_REPO_MAP_BLOCKED` adds more, separated by commas |
| `contactUrl` | Where "Ask for its removal" goes. Without it, Slatebox Cloud uses its contact page and a self-hosted server asks people to speak to whoever runs it |
| `limits` | New maps one address may have made in an hour and a day, and all addresses together in a minute and a day. Opening a map that is already made is not counted |

A server with no way to reach github.com says so on the page, and nothing else is affected.

## Taking a repository out

A map is made from public source, and each page says that the repository's owners did not make or endorse it. An owner
who wants theirs taken out uses **Ask for its removal** on the map's page. To do it, add `owner/repo` (or `owner`, for
all of them) to `blocked` and restart the server. The map, its picture, its embed and its badge then answer 404, and
what was kept is deleted at the start. Copies people made as their own slates stay theirs.

## What is counted

On Slatebox Cloud only, by the day, in the same counters as the rest (Admin › Growth), never with the repository's name
or an address: `map-view` (a page or an embed), `map-made`, `map-copy` and `map-badge`. A browser that sends Do Not
Track or Global Privacy Control is not counted. GitHub's picture proxy keeps a badge for its readers, so `map-badge`
shows that badges are in use, not how many people saw one.
