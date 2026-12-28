# Changelog: slatebox-mcp

All notable changes to the `slatebox-mcp` npm package (the Slatebox MCP server and its local CLI) are recorded here. Releases are tagged `slatebox-mcp@X.Y.Z` in
[Slatebox/slatebox](https://github.com/Slatebox/slatebox) and published to npm as
[`slatebox-mcp`](https://www.npmjs.com/package/slatebox-mcp).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this package
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Sections are generated from
[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) that touch this package, by
[git-cliff](https://git-cliff.org) when a release is cut with `scripts/release.mjs` (see
[docs/releasing.md](../../docs/releasing.md)). Notes written by hand under [Unreleased] become that
release's highlights.

## [Unreleased]

### Highlights

- `describe` also says how to draw a slate people can read at first sight (`drawing`): how wide, how large the words, one color for each kind of note.

## [0.23.7] - 2026-12-16

### Highlights

- The slate and course views name your Slatebox as their app domain and as the only target of their "Open in Slatebox" link, for ChatGPT (`openai/widgetDomain`, `redirect_domains`). Other hosts ignore these keys.

### Fixed

- **mcp-apps:** OpenAI app-review fit on the shared directory surface ([794a67da](https://github.com/Slatebox/slatebox/commit/794a67dae7e785f5b749b842c8b5bbd4bd4b8d05))

## [0.23.6] - 2026-12-16

### Highlights

- **Who can open it, in one sentence.** A result that hands the person a slate now carries a `tell them:` line (and
  `forPerson.tell`): the link plus who can open it, for the agent to pass on as written. A new slate says "It is private
  for now." with the team offer, a new slate in a project says its people can open it, an invite link says anyone
  who has it can open the slate, and an edit of an existing slate makes no claim. Same words as the hosted `/mcp`.

### Added

- **agent-slates:** say who can open an agent's slate, and bring a signed-out person back to it ([6c3b7a04](https://github.com/Slatebox/slatebox/commit/6c3b7a04dadc92d9993917fc377d932ca36911b0))

### Fixed

- **agent-slates:** say a new agent slate is private, not that only the person can open it ([a31d30fe](https://github.com/Slatebox/slatebox/commit/a31d30fe598adb47235c2a964d1c85b0d950a940))

## [0.23.5] - 2026-12-14

### Highlights

- **The team offer, once per slate.** After a result hands the person a slate, the say line now asks the agent to offer
  once to bring their team in: an invite link it can make (with `slates:share`), or Share on the slate (without it).
  Later results on the same slate in the session give the link only, with no share line, so the agent never asks on
  every edit. A run that made an invite still says to send it.

### Added

- **agent-slates:** make sharing the next step after an agent makes a slate ([16afcc69](https://github.com/Slatebox/slatebox/commit/16afcc69eea91a76159b874d10deaaf17d45bd0f))

### Fixed

- bare /canvas goes to /new (never blank), slates options.id index, builder nits ([b782669e](https://github.com/Slatebox/slatebox/commit/b782669ee4f91227fb2cbc21b97ce01298f95253))
- **shared-link:** leftovers E7/E8/E14 - Huddle for visitors, allowCopy, guest sharer name, dwell step, agent reply, own-slate step ([bcfb55d8](https://github.com/Slatebox/slatebox/commit/bcfb55d853289e1c8116ac3cfee60b5b26c8ab79))

## [0.23.4] - 2026-12-14

### Fixed

- **courses:** refuse publishing a course that asks before it teaches, check again after publish, read numbers as people write them ([026de7ac](https://github.com/Slatebox/slatebox/commit/026de7aca313cb3ae8963cdae78e47e1da95283f))
- **agents:** measured token figures, README counts from the manifest, installer version drift ([c84871f6](https://github.com/Slatebox/slatebox/commit/c84871f666ebc4ee9b2577e014c7992c6d32a7f1))

## [0.23.3] - 2026-12-13

### Highlights

- **The share line no longer sends an agent into a refusal.** After a saved change, `share:` names
  `slatebox.slates.issueInvite` (or `create_slate_invite`) only for a token that may share. Once an invite call in the
  session is refused for `slates:share`, the line tells the person to press Share on the slate and copy its link.
  Until the server knows, it names the call and that fallback. The hosted `/mcp` reads the connection's scopes, so it
  always knows.
- **Requests become slates.** The server instructions now say that a diagram, mind map, flowchart, whiteboard,
  brainstorm, retro board, Gantt plan, course or slides the person asks for is drawn on a slate (a link the team edits
  live), not left as chat text.

### Added

- **presentations:** a one-line topic has its points planned, not a 422 (A16b) ([bfc08609](https://github.com/Slatebox/slatebox/commit/bfc086092dcd9b392be0c8fd5cb285d5f6da5152))
- **agent-slates:** count the agent door, end the share dead end, land agent slates in front of the person ([14f408a7](https://github.com/Slatebox/slatebox/commit/14f408a7c7ad89c5e77e7004fb889c27049b0eaf))

## [0.23.2] - 2026-12-13

### Highlights

#### Highlights

- **The agent is told to give the person the link.** A tool call or `exec` run that saves a change now also says
  `say: Give the person this link in your reply, …` and, where `show_slate` is listed, the `show_slate` call that
  draws that slate in the conversation (`forPerson.say` and `forPerson.view` in `structuredContent`). `show_slate`'s
  own answer says to give the link too, since not every host shows the view. The hosted `/mcp` answers the same.
- **Run it yourself.** The first result in a session that hands the person a slate says once that Slatebox is free
  and open source and that `npx slatebox install` runs your own; the README has a "Run Slatebox yourself" section.

### Added

- **courses:** the quick run leads everywhere a course is offered (MCP, library, start page) ([cab5eba4](https://github.com/Slatebox/slatebox/commit/cab5eba4a7c1db93edad8a91203252be4434be47))
- **mcp,chat:** hand the person the slate; chat removes any agent on the slate ([d388f7ea](https://github.com/Slatebox/slatebox/commit/d388f7eacd25df44386974128d8714e838be14be))

### Fixed

- **courses:** badge checks wording everywhere; /new keeps the quick-run space when the catalog has none ([4817ab61](https://github.com/Slatebox/slatebox/commit/4817ab6101be284624cb516b5a00cda1ab963739))

## [0.23.1] - 2026-12-12

No user-facing changes are recorded in Conventional Commits for this release.

## [0.23.0] - 2026-12-12

### Highlights

- **A presentation in one call.** `create_presentation` (and `presentations.create`) takes a `topic` or an
  `outline` as well as a slate: the points are drawn as a mind map on a new slate your team can edit, and the
  deck is planned in the same call. `mode: "preview"` plans it and saves nothing.
- **The same tools as the hosted server.** The client now has `courses.fromSlate` (a course from your own
  slates), `team.fromSlate` (a team from the people on a shared slate) and `presentations.coach.keep`, which
  the hosted `/mcp` already served (307 methods before, 310 now).
- **Plain tool text.** Typed tool descriptions and method titles say "model settings" and "agent" in place
  of "AI", and drop the old catalog labels; the server describes itself with the same one sentence as
  `server.json` and the README.
- **`slatebox describe` gives the whole index.** With nothing asked it prints what the MCP `describe` tool
  answers: the rules, the limits, three example scripts and what it makes, then the areas, slates and
  presentations first.
- **The person gets the link.** A tool call or `exec` run that saves a change ends its answer with the slate's
  address for the person and one line on inviting their team (`forPerson`, in the text and in
  `structuredContent`), as the hosted `/mcp` does. The share line names `create_slate_invite`, or the `exec` call
  when that tool is not listed.
- **Quick runs of courses.** `courses.publish` answers with `quickUrl` (the quick run, about 10 minutes) for a
  course over 20 steps; `learn.enroll` and `learn.courseStep` take `run: "quick" | "full"`; progress names the
  nearest finish (`finish.left`, `finish.run`) and, after the quick run, `quickDone` and the stop the full course
  goes on at (`next`).

### Added

- **courses:** three new library courses for teachers, agent teams and new hires ([60603199](https://github.com/Slatebox/slatebox/commit/606031994a9cdcb774641a85db9650365493d061))
- **courses:** quick run, about 10 minutes, and a finish line people reach ([4c42b31d](https://github.com/Slatebox/slatebox/commit/4c42b31d7b13e0ebe3b888bbea3a017927ff92f2))
- **teams:** team from a shared slate: worked-together card, team.fromSlate, Ask Slatebox parity ([5dacafde](https://github.com/Slatebox/slatebox/commit/5dacafdea7af5b2abdfb378eefece94860b90181))
- **presentations:** quality bar for agent-made decks (coach, never refuse) ([39f4efe9](https://github.com/Slatebox/slatebox/commit/39f4efe969dac340617ecc2e653c3dd2b15ae1c5))
- **learn:** make a course from a slate (team training from your own slates) ([5d95a09d](https://github.com/Slatebox/slatebox/commit/5d95a09d232de2303bc9cacaae3c23d098ce20df))
- **agent-onramps:** slate links for the person, one-click MCP installs, MCP Registry publish ([4e5357eb](https://github.com/Slatebox/slatebox/commit/4e5357eb13142f38777c4994c5a7cc856d4d1dc6))
- **agent-surface:** create_presentation from a topic or outline; one description; agent, not AI, in tool text ([51172f51](https://github.com/Slatebox/slatebox/commit/51172f51310f30848b2a0e7fe38c3c5796ccda21))
- **courses:** finish line round 3: a clear finish, a share, saving progress, and stops to the finish on return ([44d6e49d](https://github.com/Slatebox/slatebox/commit/44d6e49dae263590298b123ed04ec993cc046b20))
- **first-run:** the first board cheers, arrivals land on their goal, course runs are measured ([07d59e9c](https://github.com/Slatebox/slatebox/commit/07d59e9c5ae47cb4ab6bd41ab8a8063fd9acc7c7))
- **agent-reach:** canonicals only to site pages that exist; crawler actions match the app; MCP version and CLI index ([4f68ed40](https://github.com/Slatebox/slatebox/commit/4f68ed407e1a8cbb16c8b246575e94ac1354da74))

### Fixed

- **train:** round-1210 union fixes: presentations.coach.keep namespace + audit, combined counts ([6f33d344](https://github.com/Slatebox/slatebox/commit/6f33d34479ae407849e4d66fcd73434856399935))
- **teams:** team.fromSlate description says what preview does, not what the assistant should do ([51a73d81](https://github.com/Slatebox/slatebox/commit/51a73d813933773489c6818de68522ba6affa232))
- **agent-onramps:** share line names the exec invite call when create_slate_invite is not listed ([44769282](https://github.com/Slatebox/slatebox/commit/44769282e57b377ccbf10509eb3dea424ee205bd))
- **courses:** a finished quick run is the place; quick runs are 12 stops or fewer ([4627cdcd](https://github.com/Slatebox/slatebox/commit/4627cdcd975a90b06ae901dad90da86ede61c45f))
- **ci:** green CI on Node 22.13 and honest Mac suites ([33a9e839](https://github.com/Slatebox/slatebox/commit/33a9e83990d4c22470130eb3eb4aeaef788f995d))
- **learn:** quick run finale says one badge %, names the next stop, moves the address ([ec0972e8](https://github.com/Slatebox/slatebox/commit/ec0972e80a18d31745cfd128d24835eef4703045))
- **ci:** self-host job skips the JSX test it cannot install for; a throttled link is not a dead one ([bcaa1471](https://github.com/Slatebox/slatebox/commit/bcaa1471438c3cff615b0a48625c2efda18481cf))
- **courses:** courses.build.try takes a spectrum's own tagged answer, so the builder preview can answer the warm-up spectrum ([5b782da9](https://github.com/Slatebox/slatebox/commit/5b782da97772abd1a09c804fa6aa5bf7882f6470))

## [0.22.1] - 2026-12-08

### Fixed

- **mcp:** tool-hint guard over the wire, and three more destructive hints ([b948483d](https://github.com/Slatebox/slatebox/commit/b948483d4ba7b5e12ba8acd3010c3eaaf5a694f9))
- **mcp:** improve_course_build is destructive, and the hint guard reads "changed and kept" ([82809903](https://github.com/Slatebox/slatebox/commit/82809903c0e8a34457edb48bbb3a6950f846a8f7))

## [0.22.0] - 2026-12-07

### Fixed

- **projects:** an infographic is a slate in a project too; tests restated for the three new tools; contract regenerated ([93f4f607](https://github.com/Slatebox/slatebox/commit/93f4f607a7fd90892e4bbbc9bf0be8c14bf1f092))

## [0.21.0] - 2026-12-07

### Highlights

#### Highlights

- **Your coding agent's diagrams on a slate.** `slatebox-mcp connect` wires Claude Code and Codex
  hooks into a project: the agent's ```mermaid blocks appear on a Slatebox slate, updated in place,
  and your next message carries a short note of what you changed there. `status` and `disconnect`
  go with it. Opt-in per project; only the redacted diagram text and the slate name leave your
  machine. The round trip's record lives in your config folder, never in the repo; flowcharts
  update in place and keep your renames, deletions and moves at every later revision; edits from
  anyone else who can edit the slate are never sent to your agent.

### Added

- **slatebox-mcp:** connect, status and disconnect for the coding-agent diagram round trip ([1601492a](https://github.com/Slatebox/slatebox/commit/1601492a7dea2426f9996ab71b3ab37ecd18cfdb))

### Fixed

- **slatebox-mcp:** round trip Stop hook runs in the foreground and detaches itself ([f2e8cbdc](https://github.com/Slatebox/slatebox/commit/f2e8cbdcba1d6a12b13cfa611291d11f5feb2983))
- **slatebox-mcp:** round trip review fixes (state out of the repo, safer digest, lasting edits) ([75e098ce](https://github.com/Slatebox/slatebox/commit/75e098ce8a1141e22817ca8e796932817ad23b36))

## [0.20.16] - 2026-12-07

### Added

- **learn:** make the badge worth showing (Add to LinkedIn everywhere, share card, live README badge, alignment fix) ([a20bdf99](https://github.com/Slatebox/slatebox/commit/a20bdf9981ee7f22a88b4df2af87a86407754ca5))

## [0.20.15] - 2026-12-07

### Added

- **diagrams:** device sign-in purpose diagrams + touched on slates.importMermaid (interface) ([003bab6f](https://github.com/Slatebox/slatebox/commit/003bab6f1f6194c53cc1f51e666f2b4fc891e69a))

## [0.20.14] - 2026-12-06

### Added

- **learn:** two more deep AI courses, Build a tokenizer from scratch (minbpe) and Bigrams to an MLP (makemore), published ([4c5c01fd](https://github.com/Slatebox/slatebox/commit/4c5c01fd1865fc43a4efbe351bc489523e12c38b))
- **learn:** a third AI course, Evals: how to tell if an LLM app works, in our own words, published ([d6f63676](https://github.com/Slatebox/slatebox/commit/d6f63676bf24571299f682cd8937d7d46b86aa4f))

## [0.20.13] - 2026-12-06

### Added

- **library:** presentations and infographics publish like courses ([8f91b3b5](https://github.com/Slatebox/slatebox/commit/8f91b3b527af4f9fb13eeceacedb34b50d9af3fd))

## [0.20.12] - 2026-12-06

### Added

- **launch:** per-network knobs for the start allowance and the course builder ([3cbcc0c5](https://github.com/Slatebox/slatebox/commit/3cbcc0c5c82e551fc6a3794b3574d08e63a25126))

## [0.20.11] - 2026-12-06

### Added

- **boards:** reshape a board in place by chat, every card kept ([abd2958a](https://github.com/Slatebox/slatebox/commit/abd2958a258be44e46749f53c9422dac4d7b7e9d))

### Fixed

- **course-builder:** a blocker is never a dead end: always offered, with a fix-it-myself path ([b7ef1413](https://github.com/Slatebox/slatebox/commit/b7ef14133052308dc0789ff87ad4a947cef3fad0))
- **course-builder:** review of the fix-it-myself path: leave it out never breaks the course, a fix is never lost ([7a3ff29a](https://github.com/Slatebox/slatebox/commit/7a3ff29af43cdb329cc87d964ff6a2ebe966ab72))

## [0.20.10] - 2026-12-06

### Added

- **library:** /infographics, public and copyable on Cloud and self-host ([af1898dd](https://github.com/Slatebox/slatebox/commit/af1898dddac8c703b77dcb1d0860a0bc045b4d1e))
- **ask:** make an infographic, a presentation or a course from the start pane ([f531119a](https://github.com/Slatebox/slatebox/commit/f531119a73de84c5f0bc0ea85f4939b71ecd6328))
- **courses:** the quality bar never refuses; Slatebox coaches and improves the course in conversation ([3d7d3c26](https://github.com/Slatebox/slatebox/commit/3d7d3c269a7f679613d75356169bf53084546b28))

### Fixed

- **courses:** coaching keeps the better course, targets what the bar still misses, never dead-ends on inferred sensitivity ([59de91eb](https://github.com/Slatebox/slatebox/commit/59de91eb5e5ab12bfbe63c5ab5eeb7e8d36a617b))
- **courses:** a quality review that cannot run never blocks a publish; a reviewer listing survives an unchanged republish ([b2d64f4f](https://github.com/Slatebox/slatebox/commit/b2d64f4fab0917c5d3568f8e1b76c5d7669dba70))

## [0.20.9] - 2026-12-06

### Added

- **learn:** My courses page, sidebar row, courses.myCourses on every surface ([f410f1f0](https://github.com/Slatebox/slatebox/commit/f410f1f0174fb6e74a373d036334e90180c7b04f))
- **present:** node push-ins, so decks come close to single notes and show their details ([b9323433](https://github.com/Slatebox/slatebox/commit/b9323433cfd8862b5781187b9a00bebdad5b5426))

### Fixed

- **learn:** My courses review: made needs slates:read on a token, "my classes" stays with Classes, search skips my courses ([7a647cfc](https://github.com/Slatebox/slatebox/commit/7a647cfc80edb58b5cca4cb07f7bfb7a33be3be9))
- **train:** edu train c11: the train groups on the tip ([92eccb84](https://github.com/Slatebox/slatebox/commit/92eccb84f2e817a6a711a1849240558fb46361fb))
- **courses:** a course from your own post is judged on what it can teach ([cbac9679](https://github.com/Slatebox/slatebox/commit/cbac9679a161e94506b6c19b3672119c0ae6fd4a))

## [0.20.8] - 2026-12-05

### Added

- **library:** library packages, the public catalog, imports and self-host badge issuer ([5e30e69f](https://github.com/Slatebox/slatebox/commit/5e30e69fd1a2ab75624df9b0ba3eddbbb5d214c2))
- **courses:** make a course from your own posts, in conversation with Slatebox ([b83ad94a](https://github.com/Slatebox/slatebox/commit/b83ad94a7ccd6ede734a390269d4a04409aefea9))

### Fixed

- **library:** answer keys to signed-in accounts, publish an imported draft, one switch, bounded cache ([6782e33c](https://github.com/Slatebox/slatebox/commit/6782e33ce77c64ebecf861c7927871da838bc371))
- **library:** packages.* on train/launch3: catalog category from the fixed set; guards list the new pages and writes ([aa69d29b](https://github.com/Slatebox/slatebox/commit/aa69d29bb9b71fabb0062045f09955069e249c21))
- **courses:** a link that moves to another site says so; a post's words never make a course sensitive ([a90b5ead](https://github.com/Slatebox/slatebox/commit/a90b5ead232402ea572a3bfd9e5d3ba2f182362c))
- **courses:** adversarial review of courses from your own posts ([0cdb11dd](https://github.com/Slatebox/slatebox/commit/0cdb11dd795aeb00a4b6e9da40f18f05781509c0))
- **train:** next train c11: the picked branches meet the train's guards ([0be6e46f](https://github.com/Slatebox/slatebox/commit/0be6e46f274b7ffacae9cc98ec0d07100809e4cf))

## [0.20.7] - 2026-12-05

### Added

- **learn:** the course player plays camera beats: one per press, skip to the question, resume on the beat ([b017c8c7](https://github.com/Slatebox/slatebox/commit/b017c8c77f63ed98015b3536e44f123187cf0703))
- **mcp:** show_course, a course inline in the conversation; build courses and slates by conversation from any agent ([781394b8](https://github.com/Slatebox/slatebox/commit/781394b8c1ad3414b2403eb6f006b4af0c735787))

## [0.20.6] - 2026-12-05

### Fixed

- **learn:** course research answers a list again (TEST v2.10.6 few_sources regression) ([097fe2ff](https://github.com/Slatebox/slatebox/commit/097fe2ff23e09e0531cbdf83f4998b13f2a73d56))

## [0.20.5] - 2026-12-05

### Added

- **learn:** public course drafts built to pass the quality bar (bar unchanged) ([715d02e1](https://github.com/Slatebox/slatebox/commit/715d02e1ea255d77c05c5863cd45b619c81a990b))

## [0.20.4] - 2026-12-05

### Fixed

- **mcp:** honest hints for the course tools (OpenAI plugin review rescan) ([ceea57bb](https://github.com/Slatebox/slatebox/commit/ceea57bbfe6a3335ee76aa85b480ae3cb25a7476))

## [0.20.3] - 2026-12-04

### Fixed

- **learn:** learn.respond takes a multi-question check's sub-question id (stepId~q2) exactly as the compiler names it ([11f8c2c6](https://github.com/Slatebox/slatebox/commit/11f8c2c6ce406dae4bfcccf54ebf68b39216c3c9))

## [0.20.2] - 2026-12-04

### Added

- **learn:** server answers, grading and class tallies for round 2 smart components (A1) ([287e3639](https://github.com/Slatebox/slatebox/commit/287e3639a937c63768c65a109de18bf672aa1e90))

## [0.20.1] - 2026-12-04

### Fixed

- **mcp:** honest hints for create_slate_invite and add_comment (OpenAI plugin review) ([d878d1fc](https://github.com/Slatebox/slatebox/commit/d878d1fcd90bcc3cad5e7e916a1c1411b5b92194))
- **mcp:** delete_slate says it goes to the 30-day trash; protect_slate_invite is destructive (an end date or password takes access away) ([1aeb8f76](https://github.com/Slatebox/slatebox/commit/1aeb8f7666a1c71d71d4ebadc37090e81d6560f2))
- **slatebox-mcp:** classify an out-of-memory script as memory in CI ([60f8b02d](https://github.com/Slatebox/slatebox/commit/60f8b02deefdb041c729977d80c0884d29b0aa55))

## [0.20.0] - 2026-12-04

### Added

- **chat:** import pickers in Ask Slatebox (conversational parity U2, integrated) ([0d3a1091](https://github.com/Slatebox/slatebox/commit/0d3a1091eef4dbb1ba45116ba5e63ee0e1598569))
- **ask:** share, present, rooms, Live and huddle by plain words (conversational parity U4, integrated) ([a9456952](https://github.com/Slatebox/slatebox/commit/a9456952b86747ea455c152a759b81dd9fcb2a70))
- **ask:** facilitation and slate controls in Ask Slatebox (conversational parity U5, integrated) ([156631ff](https://github.com/Slatebox/slatebox/commit/156631ff7160cd33f372f0346853111e50c3ede0))
- **agents:** advertise the full agent surface and guard conversational parity (U6, integrated) ([49be6c89](https://github.com/Slatebox/slatebox/commit/49be6c89a4cee9b60f9594a0f9f60a1f423d6073))

### Fixed

- **agents:** conversational parity on describe-by-area: one instruction set each within 1,000 characters, purposes for the brand, evidence, huddle and signoffs areas, describe --area and --served together ([835b1653](https://github.com/Slatebox/slatebox/commit/835b1653eeb644111ed67463c934a228cde8ba1d))

## [0.19.0] - 2026-12-04

### Highlights

#### Highlights

- **A short `describe`.** With no input, `describe` now answers with an index: every area (slates, comments, projects, courses and so on) with a one-line purpose and its method names and titles, the rules, the limits and the example scripts, about 18,500 characters (about 4,600 tokens) instead of about 37,700. `describe({ area: "slates" })` gives an area's methods with their full declarations, types and error codes; `q` (or `query`) finds methods by words, and `methods` names them, as before. Every detailed answer stays within 40,000 characters and names the methods that did not fit in `more`. The server's instance descriptor (canvas and board vocabularies) comes only with `include: ["instance"]` or `area: "instance"`. `slatebox describe --area AREA` does the same in the terminal.

### Added

- **mcp:** describe answers with a short index of areas; area, q or methods give full types ([6a5e450d](https://github.com/Slatebox/slatebox/commit/6a5e450dc3b88fdf75275f45b2805e4bcacd4483))

### Fixed

- **oauth:** /mcp?tools= has its own protected resource metadata naming that exact address ([06138162](https://github.com/Slatebox/slatebox/commit/0613816281e19e1c34eca3ed63f902f3d331808d))

## [0.18.0] - 2026-12-04

### Highlights

- **Exec-first tool list.** The server now lists `exec`, `describe` and about ten core typed tools by default (`list_slates`, `get_slate`, `create_slate`, `edit_slate`, `show_slate`, `import_mermaid`, `create_presentation`, `list_components`, `search_icons`, `start_course_build`) instead of every typed tool: about 7,000 tokens instead of about 103,000. Every typed tool still answers by name, `exec` reaches every method and `describe` lists them. `--typed-tools` (and `SLATEBOX_MCP_TYPED_TOOLS`) takes `core`, `all` or `off`; `on` still means `all`. With `--http`, `/mcp?tools=all` lists every typed tool for that connection. The instructions and the `exec` description name every area in plain words.

### Added

- **mcp:** exec-first tool list, core typed tools by default ([0ea6d70f](https://github.com/Slatebox/slatebox/commit/0ea6d70fc6154b0c20fb7c128c90c8be41f1447e))

## [0.17.2] - 2026-12-04

No user-facing changes are recorded in Conventional Commits for this release.

## [0.17.1] - 2026-12-04

### Fixed

- **courses:** research says when this server's agent can't search the web ([fdbaef67](https://github.com/Slatebox/slatebox/commit/fdbaef6751c7821caebb47d94391ec960b1c3d92))
- **courses:** get_public_course_allowance works with a new token's scopes ([05cd9ec6](https://github.com/Slatebox/slatebox/commit/05cd9ec675deb7467a8a87d7756356ec7ee5a8fd))

## [0.17.0] - 2026-12-04

### Added

- **courses:** caps and a spending ledger for public course builds (u04) ([a47b0c6a](https://github.com/Slatebox/slatebox/commit/a47b0c6a9105848e3d961c6c10e4053b6a399e20))
- **learn:** cites and verified sources for public courses on the course-slate design (u02, kept pieces) ([f4b800d3](https://github.com/Slatebox/slatebox/commit/f4b800d31fa3240532d26f18c6c3fc0e6cb7de4c))
- **courses:** build a public course by talking with the agent (public courses u05) ([bdf742b2](https://github.com/Slatebox/slatebox/commit/bdf742b259f7d2bc46722bfd62f94421f5130fc4))
- **courses:** the public course builder makes slates: compileCourse() is its only output (u05 on the course-slate base) ([9277d506](https://github.com/Slatebox/slatebox/commit/9277d50695d2ba6de78152419f62e22cde08dd4f))
- **courses:** publish, visibility, reports and ratings for public courses on the course-slate design (u06) ([bd87d99e](https://github.com/Slatebox/slatebox/commit/bd87d99e95f6beb2b6cdff1b9d63af5abcf62e23))
- **courses:** coming back on the course slate - quick recalls, the finale rating board, next course, delight (public courses u08) ([8485a5cb](https://github.com/Slatebox/slatebox/commit/8485a5cbbb9ad0d5ab642bc6d3800686b312c4a8))
- **learn:** certificate issuer and badge rules for author courses (public courses u09) ([a7e82581](https://github.com/Slatebox/slatebox/commit/a7e825812264e84c1e056ae0034a1fdf8b79312e))
- **learn:** u09 on the course-slate design: learners hear why no certificate came; published courses name their author ([bbe4209d](https://github.com/Slatebox/slatebox/commit/bbe4209dc0c178addc50f265862372ac74947e88))
- **courses:** public course catalog at /courses on the course-slate design (u10) ([ec0d7741](https://github.com/Slatebox/slatebox/commit/ec0d774191e0fa491433fd3a88c96f85718e5184))
- **courses:** a whole public course by conversation over MCP, the CLI and the API (public courses u11) ([b755e725](https://github.com/Slatebox/slatebox/commit/b755e7258d62c40067f88ff1eeade116ab63829a))
- **courses:** the public course builder page, /courses/new, on the integrated courses branch (u07 with u11) ([1e4e4342](https://github.com/Slatebox/slatebox/commit/1e4e4342fe1efaa42b9299203394e93df8d30812))

### Fixed

- **courses:** u05 review - disclaimer survives discard, angle scope-checked, spam names cut, site reading works ([d876b131](https://github.com/Slatebox/slatebox/commit/d876b131180ed3bb04be9f45bdea89dfbf223421))
- **courses:** u05 review - fail-closed scope check, section titles policed, publishable badge names ([e0d8cafc](https://github.com/Slatebox/slatebox/commit/e0d8cafcc9eec1200d66364c77247f1b3ed42ea9))
- **learn:** u09 review - brand teams prove the registered domain, learners see the badge they get ([4399dd3e](https://github.com/Slatebox/slatebox/commit/4399dd3e559cf0f3c76e9fb1a8d3b726ad5b2642))
- **courses:** integration of u05, u06, u08, u09 and u10 for u11 ([0e04d070](https://github.com/Slatebox/slatebox/commit/0e04d07094cba1dc6afe86724653b63d92b73de7))
- **courses:** u11 review: course tools usable on /mcp/apps, questions cite a source, a changed course is reviewed again ([d15ed75a](https://github.com/Slatebox/slatebox/commit/d15ed75aa48876bf438025271b96282f780e20c3))
- **courses:** a published course's boards answer; an agent tries a component by its step ([c9091142](https://github.com/Slatebox/slatebox/commit/c9091142476a71abd3c09f1a70d64345e90ef3b5))

## [0.16.0] - 2026-12-04

### Added

- **learn:** the learning boards are smart components everywhere (course-slate A1) ([65025d3e](https://github.com/Slatebox/slatebox/commit/65025d3e4862e76cd365a314212c2026a4c7af82))
- **learn:** A5 per-learner answers on a course slate (learn.respond componentId, learn.tally) ([e2bda1eb](https://github.com/Slatebox/slatebox/commit/e2bda1eb3d35f90f9a97360428e2bb6226cecff5))
- **learn:** stop and resume a course slate anywhere; a guest who signs in keeps it all (course-slate A7) ([b7199590](https://github.com/Slatebox/slatebox/commit/b7199590eeed90bec860bc22a1d9d79ba2d3ab23))
- **learn:** A9 switch over: a course IS a slate, and nothing else plays one ([e90cc948](https://github.com/Slatebox/slatebox/commit/e90cc9482e12a398b1f93de0ce616b6ce55faa5f))

## [0.15.0] - 2026-12-04

### Fixed

- **presentation:** Gemini 4 Neon as a working presentation fallback ([f4f19525](https://github.com/Slatebox/slatebox/commit/f4f19525e8148af94480ad5f98bddc83db967c86))

## [0.14.0] - 2026-12-03

### Added

- **learn:** guided course player; Start course enrolls, never copies ([60afc609](https://github.com/Slatebox/slatebox/commit/60afc6095cd10dccb1d0226c9e22497f7e47bc36))
- **learn:** course certificates as signed Open Badges 3.0 credentials ([14581541](https://github.com/Slatebox/slatebox/commit/145815410f13e123327020ac41ed2894d83174eb))

### Fixed

- **learn:** player actions pass the no-plans and MCP coverage rules ([40e5aac7](https://github.com/Slatebox/slatebox/commit/40e5aac7298c2d14900dbf6164edef43ccde5d2d))
- **learn:** only Slatebox library courses are Slatebox-issued; under-13 learners by initials ([590a60c2](https://github.com/Slatebox/slatebox/commit/590a60c2a5255d217cff1b7f446ea98e9b73a867))

## [0.13.0] - 2026-12-03

### Added

- **classroom:** Google Classroom for teachers - classes in, assignments out, scores back ([1cf3e7d3](https://github.com/Slatebox/slatebox/commit/1cf3e7d3c089fa9e9cbde201b9ebb7a01cd54497))

### Fixed

- **classroom:** review - shared Google grant, write scopes, sweep record, honest copy ([96f13948](https://github.com/Slatebox/slatebox/commit/96f13948c07946a6fabc6473936ca42852b6c5d8))

## [0.12.0] - 2026-12-03

### Added

- **learn:** one plain email when a course is assigned to an address ([8823fbc2](https://github.com/Slatebox/slatebox/commit/8823fbc26283ee07e74e67d128f9628f96f7f17b))
- **lti:** LTI 1.3 tool provider - launch, JWKS, Dynamic Registration, Deep Linking, class lists, grades ([80723f03](https://github.com/Slatebox/slatebox/commit/80723f03a3c941d28118932a095c473c06e27545))
- **classes:** classes and rosters on every surface; Clever and ClassLink apps ([362ff91a](https://github.com/Slatebox/slatebox/commit/362ff91a922ee53419ba7bdd009c555490fee1ec))
- **classes:** no upsell for students, school-allowed Google/Microsoft sign-in, copy forward, read-only last term ([96671385](https://github.com/Slatebox/slatebox/commit/96671385d0d036bdc10f0995592b92ea150b452c))
- **classes:** Clever dormant behind settings.roster.clever.enabled (default off) ([1435f41d](https://github.com/Slatebox/slatebox/commit/1435f41d29cdcc2efd2d9007578936d9235c1ae0))

## [0.11.0] - 2026-12-03

No user-facing changes are recorded in Conventional Commits for this release.

## [0.10.1] - 2026-12-03

No user-facing changes are recorded in Conventional Commits for this release.

## [0.10.0] - 2026-12-03

### Added

- **rooms:** Join by phone room server, phone routes and host actions (JP2) ([c3d9f0c0](https://github.com/Slatebox/slatebox/commit/c3d9f0c0f56dc4b0286d7eee94702e960e0a3490))
- **rooms:** Join by phone page at /j (JP3) ([7058fb6c](https://github.com/Slatebox/slatebox/commit/7058fb6cbdcf4f8b851252afaaf444512be32955))
- **rooms:** Join by phone presenter, Ask the room, join card and reveal into notes (JP4) ([1468e8ed](https://github.com/Slatebox/slatebox/commit/1468e8eda8a8b7808b0d3fcd190cebda06daf47a))

## [0.9.0] - 2026-12-03

### Fixed

- **images:** OpenAI GPT Image models on the images API, a hero at low quality, priced from its tokens ([98b0995f](https://github.com/Slatebox/slatebox/commit/98b0995f21a44eb86d4a098e9c0979756452a087))

## [0.8.1] - 2026-12-03

### Added

- **import:** Import from Canva, and PowerPoint files as native notes ([21d0d162](https://github.com/Slatebox/slatebox/commit/21d0d1625d8f8f4a5f196f8548a88e97253906f3))

### Fixed

- **exec:** declarations name reserved-word methods validly (slates.delete, team.export) ([53a5cc5d](https://github.com/Slatebox/slatebox/commit/53a5cc5d459d5fcdbebce41a320bb47c8da20c22))

## [0.8.0] - 2026-12-03

### Fixed

- **infographics:** G3 - say what fitting the page left out, never silently ([181cf14d](https://github.com/Slatebox/slatebox/commit/181cf14dbaf17f35073c1021cddcef4d785285cc))

## [0.7.3] - 2026-12-03

No user-facing changes are recorded in Conventional Commits for this release.

## [0.7.2] - 2026-12-03

### Fixed

- **infographics:** G1 - price a run whole before its first call, strict plans, mount the picker ([fb549d89](https://github.com/Slatebox/slatebox/commit/fb549d89f335f366e5c9fb2cb667f4e03fa1448d))

## [0.7.1] - 2026-12-03

### Added

- **ai-control:** a part's own fallback model, asked once when its model fails; presentation plans hedge with it ([6c899038](https://github.com/Slatebox/slatebox/commit/6c8990381d25804f0023892ce4df1828e3f52758))

## [0.7.0] - 2026-12-03

### Added

- **infographics:** plan, create, get, update, themes and hero actions (AppC) ([20db99ef](https://github.com/Slatebox/slatebox/commit/20db99ef47eb3b49161c9cd248f5f7a67c51373d))
- **infographics:** ship dark behind SLATEBOX_INFOGRAPHICS (off by default) ([6935bdfe](https://github.com/Slatebox/slatebox/commit/6935bdfe2700f052e44aadd138038da9a801af44))

### Fixed

- **infographics:** integrate sections, styles, agent and export ([1148661d](https://github.com/Slatebox/slatebox/commit/1148661df17b808d89eb7d9f41c6aa3a384079d6))

## [0.6.15] - 2026-12-03

No user-facing changes are recorded in Conventional Commits for this release.

## [0.6.14] - 2026-12-03

### Fixed

- **create_slate:** draw flowcharts in layers through the Mermaid layout, decisions as labeled diamonds, named by a title row ([86fa9869](https://github.com/Slatebox/slatebox/commit/86fa986978f17de89297e004efdc854b1ddbfa7c))

## [0.6.13] - 2026-12-03

No user-facing changes are recorded in Conventional Commits for this release.

## [0.6.12] - 2026-12-03

### Added

- **picture-import:** a whiteboard photo's notes are always sticky notes ([4c6e5896](https://github.com/Slatebox/slatebox/commit/4c6e5896bf152d923f6898b563b6073202fcac00))

## [0.6.11] - 2026-12-03

### Fixed

- **mcp-apps:** show_slate opens readable; mind maps drawn on both sides of the root ([d117379c](https://github.com/Slatebox/slatebox/commit/d117379c8849e2875ed3428a40887736da2179a4))
- **mcp-apps:** show_slate opens large maps on a branch, sizes its inline frame to the slate, draws notes' own outlines ([62187872](https://github.com/Slatebox/slatebox/commit/621878725f258a8fa37f79f854045bd48221bdcc))

## [0.6.10] - 2026-12-03

### Fixed

- **trash:** empty the trash reports partial failures instead of losing the count ([d4ed94b1](https://github.com/Slatebox/slatebox/commit/d4ed94b19e6c97bb4f5439bb5d3993fd402c8a32))

## [0.6.9] - 2026-12-03

### Added

- **library:** category chips show only what each tab holds, with counts ([5bc1f9f8](https://github.com/Slatebox/slatebox/commit/5bc1f9f8f6714987b1fd6341fcfe2edff4be7dcd))
- **library:** Pros and cons is the smart component; Pro/Con Analysis retired ([6e330c3f](https://github.com/Slatebox/slatebox/commit/6e330c3f65cd7c8a6e3a3f0cc5fa0761c2bf4f37))

### Fixed

- **library:** agents read a weighed board as people see it (lean, card weights) ([7e01172c](https://github.com/Slatebox/slatebox/commit/7e01172cca6a3d503388a0adbe1c468b0b1f85f1))

## [0.6.8] - 2026-12-02

No user-facing changes are recorded in Conventional Commits for this release.

## [0.6.7] - 2026-12-02

### Added

- **ai-control:** a model's reasoning effort, sent as reasoning_effort ([5c971b74](https://github.com/Slatebox/slatebox/commit/5c971b744b838b410d875b92b2019e93ad61d19a))

## [0.6.6] - 2026-12-02

### Added

- **start:** typed words on /new open a conversation with the agent beside the slate ([0efcf387](https://github.com/Slatebox/slatebox/commit/0efcf3878edcb925b3c14cda92367b31f71ce61b))

## [0.6.5] - 2026-12-02

### Added

- **architecture:** the architect agent writes the spec's names and parts, checked against the code (arch redesign S7) ([d9dc5368](https://github.com/Slatebox/slatebox/commit/d9dc536832ed05d087745edbe8692389d5e0761e))

## [0.6.4] - 2026-12-02

### Added

- **ink:** the Pen — freehand pen, highlighter and eraser on every slate, tidy ink into shapes, agents draw too ([c557a811](https://github.com/Slatebox/slatebox/commit/c557a811a1f61e4484638d53605dd877d5ea68e2))
- **walkthroughs:** record your voice over a slate's presentation; viewers replay it on their own canvas ([7bf965cd](https://github.com/Slatebox/slatebox/commit/7bf965cd8686a03c5b9f872e14af4cc3974c9b1e))

## [0.6.3] - 2026-12-01

### Added

- **shapes:** official Azure and Kubernetes icon packs (vendor icons, owner sign-off 2026-12-01) ([0067b27c](https://github.com/Slatebox/slatebox/commit/0067b27cab384e380228081aa35fb4dd98251f01))
- **shapes:** AWS and Google Cloud icon packs (owner decisions 2026-12-01) ([1066b5d5](https://github.com/Slatebox/slatebox/commit/1066b5d5204b960f0b6d9bdb14d6263dd12c1786))

## [0.6.2] - 2026-12-01

### Added

- **mermaid:** read class, state, ER, C4, architecture, kanban and quadrant charts; write class, state and ER ([67084122](https://github.com/Slatebox/slatebox/commit/6708412265ea159d347752788e8b73de6257e52e))
- **import:** picture or document to diagram, with the agent's plan first ([61476991](https://github.com/Slatebox/slatebox/commit/61476991ae4cc39c6a555068f69eb4199cc3be69))
- **voting:** dot voting and a shared timer on every slate, through the one action contract ([7108ee0c](https://github.com/Slatebox/slatebox/commit/7108ee0c84a0b6e530f3282e095860e9a3c964e2))
- **export:** slate PDF (one page or tiled, Letter/A4), PNG 1x/2x/4x, presentation PDF; export_slate and export_presentation for agents ([dd5754e0](https://github.com/Slatebox/slatebox/commit/dd5754e0415077625c0f4f288c4a2b52aab17b3d))
- **sharing:** a password and an end date on a slate's link, and a 30-day trash (free) ([41560c13](https://github.com/Slatebox/slatebox/commit/41560c13851132cb4c0e88eaeb938683581f853f))
- **presentations:** PowerPoint export with speaker notes, and presenter view ([4ef25eac](https://github.com/Slatebox/slatebox/commit/4ef25eace4bf2e1026e20863e5765a4d3023116b))
- **ideas:** private rounds on every slate, revealed together, through the one action contract ([d113138b](https://github.com/Slatebox/slatebox/commit/d113138b7cdffaba89f92fcdaca505c8806209d7))
- **shapes:** technical shape packs (cloud, Kubernetes, UML, ERD, BPMN, sequence) ([10051c7f](https://github.com/Slatebox/slatebox/commit/10051c7f311f4ee9f5ae9d30946c15df0997d70d))

### Fixed

- **exec:** describe's index fits its 40,000 with dot voting bound ([757f43cb](https://github.com/Slatebox/slatebox/commit/757f43cbd512711a916fe4d83c9f5ec65217307e))
- **voting:** review fixes — starting over asks first, board cards take dots, a cheap feed, one summary per vote ([7d780009](https://github.com/Slatebox/slatebox/commit/7d780009161aba825db1c3fd7fc9169f39924a40))
- **describe:** index summaries cut at 90 characters, so the index of every method stays within 40,000 with sharing safety bound ([3b258ac1](https://github.com/Slatebox/slatebox/commit/3b258ac1dd623b2b6b9ae0a63dc2c0c4e1dc29d4))
- **export:** a text-only note keeps its place and size in an Excalidraw file; contract regenerated ([fd5fcd53](https://github.com/Slatebox/slatebox/commit/fd5fcd53307643b3664f1c4576b7c7d220e2e895))
- **describe:** index summaries cut at 80 characters, so the index of every method stays within 40,000 with private ideas bound ([bc3467b3](https://github.com/Slatebox/slatebox/commit/bc3467b39224390ba3850a63b6f4f275fa50aee1))
- **ideas:** Group ideas arrives as a Keep/Discard draft, never saved by the agent ([0edab901](https://github.com/Slatebox/slatebox/commit/0edab901805147288bb6386eeac6fa6c2f594b85))

## [0.6.1] - 2026-12-01

### Fixed

- **projects:** Auto-organize after review — sized and bounded cost, paid answers kept under their key, safe keeps and undos ([0b0298bf](https://github.com/Slatebox/slatebox/commit/0b0298bfc5da5553c4c9ecec3cde266f47357ae4))
- **agents:** smartComponents.refine removes nothing; its removals come back held for a person ([c487b182](https://github.com/Slatebox/slatebox/commit/c487b182d15920dd6f190869176558f1a8b706db))

## [0.6.0] - 2026-11-30

### Highlights

With a token set, the server (when it starts) and `slatebox exec` (before a script runs on your machine) read which methods your Slatebox serves (`GET /api/v1/client.json`), so recipes, integrations, board imports, sign-offs and Slatebox Live reach your agent wherever your Slatebox runs them. If your Slatebox doesn't answer, the package uses its own list. `slatebox describe`, help and a command with a usage mistake send nothing; `--remote` runs on the server with its own methods. New typed tools: `draft_smart_component` (a custom smart component from plain words), `list_signed_off_versions` and `get_signed_off_version`. Release this as a minor (0.6.0), and `slatebox` as a patch that runs it.

### Added

- **mcp:** directory profile at /mcp/apps, honest tool hints, lean results ([f4fb2ce5](https://github.com/Slatebox/slatebox/commit/f4fb2ce527e5e2f86d91198ceb805f9da31963cc))
- **projects:** folders six deep, counts, sorted lists, moving many slates and a person's view, through the action contract ([8fea482b](https://github.com/Slatebox/slatebox/commit/8fea482b6e467ca1ce8f67c4f6e5650f9ff177fc))
- **agents:** build a custom smart component from plain words (smartComponents.draft) ([d3a2046c](https://github.com/Slatebox/slatebox/commit/d3a2046cf6a8165671be901bfe91d380fc56d2ad))
- **agents:** the npm MCP server and CLI reach everything the server serves ([410b1d72](https://github.com/Slatebox/slatebox/commit/410b1d7224e85f6adbd305fb07ba8d7d28ff72f1))
- **agents:** agents read signed-off versions (attestations.list, attestations.get) ([7c202aec](https://github.com/Slatebox/slatebox/commit/7c202aecba3f9a27ce25c4b79a7aa334b62ee0a4))

### Fixed

- **mcp:** directory profile review: honest import hint, side effects named, slate scopes only, leaner results ([31648fc0](https://github.com/Slatebox/slatebox/commit/31648fc0462a8fa586bd44ae89ce35a7b14eeec8))
- **agents:** smartComponents.draft is a token's door only, with its own MCP tool counted ([861e0ead](https://github.com/Slatebox/slatebox/commit/861e0ead74f9b1fc590e8464884a3b0511d4f119))
- **agents:** review fixes: no connected app reads calls or Zoom, agents get their person's sign-off files, drafts check the allowance first ([d16a2ac6](https://github.com/Slatebox/slatebox/commit/d16a2ac6d8c94255e0a4ac401d86ebef9e4476f2))
- **cli:** help, describe and bad usage stay offline; only a script run here asks for the server's methods ([8f5cc963](https://github.com/Slatebox/slatebox/commit/8f5cc96397f64756b7074935398c60c6ffcbd925))
- **exec:** describe's index fits its 40,000 with project folders and parity both bound ([92f61abb](https://github.com/Slatebox/slatebox/commit/92f61abb0c01a15f17f0bde73908e06a2d607ae3))

## [0.5.3] - 2026-11-30

### Added

- **import:** pictures in imported diagrams come in as photo notes ([871dbe14](https://github.com/Slatebox/slatebox/commit/871dbe14f0ecba466ddf87105e1ff15dbe04dfae))
- **feedback:** Send feedback in every Slatebox, Admin > Feedback, and Cloud's intake for self-hosted installs ([3b802346](https://github.com/Slatebox/slatebox/commit/3b8023462568dcfa00c82c18db05f146b973e9a1))

### Fixed

- **mcp:** no view token in exec results, a selected note labeled as data, the real revoke check tested, one refresh limit across servers ([c3a8280b](https://github.com/Slatebox/slatebox/commit/c3a8280bd9cbd145fcb383f6ce0579bcdcf49be9))
- **feedback:** review findings: intake abuse limits, agent consent on self-host, Ask Slatebox takeovers, one-click button ([b500dca4](https://github.com/Slatebox/slatebox/commit/b500dca431a73817b53a41baf101c325cb2b9d42))
- **deps:** patch the root workspace lock and raise slatebox-mcp's SDK floor ([e2f8fa5d](https://github.com/Slatebox/slatebox/commit/e2f8fa5d47b1076f61e03978cb205ac6d7f69f18))

## [0.5.2] - 2026-11-30

### Added

- **library:** bank recipes in the library, and who sees any item (just me, my team, everyone) ([674ca1d2](https://github.com/Slatebox/slatebox/commit/674ca1d2d922c04b939497b978a1ecfeef7761b4))
- **import:** import diagrams from draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz, PlantUML, XMind, FreeMind, OPML and Miro as native notes ([39c7f1dd](https://github.com/Slatebox/slatebox/commit/39c7f1ddddebb34abd89318ac8a1b87181fa6361))

### Fixed

- **recipes:** build your own recipe does what was asked, and what is shared stays safe (review fixes) ([cdd0845f](https://github.com/Slatebox/slatebox/commit/cdd0845ff3012a02a5da2c3817dfc7bf77c391a0))
- **exec:** slates.* keeps its lines in the exec description with library.setAudience named; the prompt golden recorded again ([158f82c6](https://github.com/Slatebox/slatebox/commit/158f82c64c12e5aa568e11847ab625db53a955fd))
- **slatebox-mcp:** README installs from npm, and every link in it is checked ([2ee4c5ce](https://github.com/Slatebox/slatebox/commit/2ee4c5ce2fb28f55e354be3faa43d65c77c31496))

## [0.5.1] - 2026-11-30

### Highlights

- The first version on npm with 0.5.0's changes, published from GitHub with npm provenance. 0.5.0 was
  tagged but never reached npm: its README still named the 0.4.1 release archive, and the packaging
  test stopped the publish. The release script now moves that name with the version.

### Fixed

- **mcp:** the slate view falls back to the system sans-serif for a note's font ([924a9854](https://github.com/Slatebox/slatebox/commit/924a98540db60486989ab5910342be1cc8abdb8a))

## [0.5.0] - 2026-11-30

### Highlights

- `show_slate` shows a slate inside the conversation in hosts that draw MCP Apps views (Claude, ChatGPT, VS Code). The view `ui://slatebox/slate-viewer.html` follows edits live with a read-only token for one slate that lasts 15 minutes and stays out of the model's context, and opens the slate in Slatebox.

### Added

- **present:** the slate is the presentation: a slate wears a style, Present only plays it ([c30139b4](https://github.com/Slatebox/slatebox/commit/c30139b432834f898f808a9bc28108acd430b3dd))
- **integrations:** Existing and Custom tabs; suggest a custom MCP server for the library ([3ad11f12](https://github.com/Slatebox/slatebox/commit/3ad11f12a139852ff8baee920cad9c8695168358))
- **builder:** printable pages are grid sheets: drafted, started, printed and saved as a PDF ([86cc5290](https://github.com/Slatebox/slatebox/commit/86cc52905ee689a1f90f06acec414584c7dd36c1))
- **profile:** About you, the profile a person owns that personalization builds on ([6d26caa2](https://github.com/Slatebox/slatebox/commit/6d26caa21431801fe6305a8b2d74444f172c0ef9))
- **interview:** talk with Slatebox about your work; kept facts go to About you ([c0da1786](https://github.com/Slatebox/slatebox/commit/c0da1786d61108fd489583582d1375b8a98a669f))
- **ai:** bring your own AI keys on Slatebox Cloud too ([1dcf4a08](https://github.com/Slatebox/slatebox/commit/1dcf4a08b7158731bff12ccd2aa1d4d432fcf000))
- **personal:** For you, smart components and grid sheets made for the person, built in one click ([cc4b1f69](https://github.com/Slatebox/slatebox/commit/cc4b1f699a567a83eb3c73d12ca15f6982792a4c))
- **voice:** full-duplex voice through a server relay to Gemini Live or OpenAI Realtime, bound in AI control ([06cf89ad](https://github.com/Slatebox/slatebox/commit/06cf89ad63bbe1d5c947a3a993c1fe1a1f546250))
- **integrations:** 73 verified official MCP integrations, grouped, with recipes and personalization reads ([cd690bfa](https://github.com/Slatebox/slatebox/commit/cd690bfa2414506c586b8ad464858598d51dc6b1))
- **start:** talk it through with Slatebox on the start page; each talk becomes a repeatable personal tile ([25b12cc2](https://github.com/Slatebox/slatebox/commit/25b12cc21e9e54ec98f40f6e677cce7053f3cd18))
- **profile:** learn from a data export in About you (profile.import, S3) ([74dd3f93](https://github.com/Slatebox/slatebox/commit/74dd3f93538ba92f3a118a028954b0d392673e0b))
- **viewer-decks:** presentations.get returns each step's notes and camera frame ([feda9143](https://github.com/Slatebox/slatebox/commit/feda91432f7318c41af79434dd2b189de5860814))
- **viewer-photos:** slates.addPhoto, the phone app's one write ([69548b99](https://github.com/Slatebox/slatebox/commit/69548b9984cbd76f4d52be41aca91deee3d5b17f))
- **slate-style:** gradient and picture backgrounds in the style's Background control ([ba3f0046](https://github.com/Slatebox/slatebox/commit/ba3f004631fb361a58ceb608a6dbe1cf6ea52a8f))
- **projects:** drives of slates people make, nest folders in and share ([370990e4](https://github.com/Slatebox/slatebox/commit/370990e45db9442047005e43432fe1a7c247cf69))
- **mermaid:** canonical export and sync import, the base for diagrams kept in a repository ([2a85711b](https://github.com/Slatebox/slatebox/commit/2a85711b0e75fc6dcbe545ae88500e8d20a3d5a6))
- **api:** slates.list sorts by creation; importMermaid takes an outline ([9a05d66b](https://github.com/Slatebox/slatebox/commit/9a05d66ba6fd9ad1fbad6cecee0586e1fbb1753a))
- **mcp:** show_slate draws the slate inside the conversation (MCP Apps view) ([7707b654](https://github.com/Slatebox/slatebox/commit/7707b654ab19bd1bd1bfbd171343f45de4bd6127))

### Fixed

- **style:** canvas and player agree, captions sit like the posters, agents and old decks wear styles natively ([ac0168a3](https://github.com/Slatebox/slatebox/commit/ac0168a395757aef09ef0d4de3d67d35a4fee8d3))
- **integrations:** no path secrets in the library, honest consent, Cloud cards age out ([34f67689](https://github.com/Slatebox/slatebox/commit/34f676895d310c5e7f47fe21ad32570acaf81cfa))
- **builder:** a described smart component builds a board; agent plans repair themselves and fail in plain words ([32e1c745](https://github.com/Slatebox/slatebox/commit/32e1c745ce27dede02144f95498a59a99e687ebe))
- **builder:** smart components drafted as working tools, held to a quality gate; agent wording ([d946620d](https://github.com/Slatebox/slatebox/commit/d946620db0026293d387b8872bbedad3a0e5a597))
- **builder:** grid sheets print their own words; honest evals; Print docked on phones, hidden in Present ([315e905e](https://github.com/Slatebox/slatebox/commit/315e905e571f6367fcd1e06312bcb68e9883eadf))
- **library:** list the categories there are; a tool description that asks for nothing ([64b82b67](https://github.com/Slatebox/slatebox/commit/64b82b67058efe034a3a4725b91e30e52a266872))
- **recipes:** what the first local run found; docs for projects, recipes and webhooks ([ed937e37](https://github.com/Slatebox/slatebox/commit/ed937e37680bb516be620793e2e7c4000045593b))
- **projects:** a project link's holder sees the slates the link grants ([0a181e82](https://github.com/Slatebox/slatebox/commit/0a181e824cf19fba4bce7dab637b116b4852273a))
- **gallery:** retire the Microsoft Entra directory card; Slack keeps the neutral mark ([5fbb49f1](https://github.com/Slatebox/slatebox/commit/5fbb49f1cc43c4f874a7b8970ff6aed613497aca))

### Security

- **security:** typed notes and lines, threat model, CRA Annex VII and FDA templates ([2869d2c6](https://github.com/Slatebox/slatebox/commit/2869d2c6daabdb4a0e454822f0c107b7c9454ea0))

## [0.4.1] - 2026-11-25

### Added

- **mcp:** tool and server words lead with what people ask for ([3dd8b433](https://github.com/Slatebox/slatebox/commit/3dd8b433c264202582df50ce406ca6a1bdcbb802))
- **mcp:** sharper words for mind maps, whiteboards, retros and slides ([748e1cde](https://github.com/Slatebox/slatebox/commit/748e1cde217490a27a3fba465f3497962983facd))
- **agents:** pick-rate eval of the MCP tool list ([56ba1d7c](https://github.com/Slatebox/slatebox/commit/56ba1d7c0d79dc2e501d97aa4d0763261b0eadac))
- **admin:** agent clients and share of voice on the Overview ([dd93824c](https://github.com/Slatebox/slatebox/commit/dd93824c039978cebd1ef19ed86cd63e8b89e2ec))
- **team-move:** browser sign-in for moves, no staff review with a daily limit and audit, library to the review queue, invitations that existing accounts accept ([827c40f4](https://github.com/Slatebox/slatebox/commit/827c40f437fd207a002fff39d9839485910e60b5))

### Fixed

- **mcp:** keep the exec lead and describe_instance words as they were ([86435713](https://github.com/Slatebox/slatebox/commit/86435713730f71b619104bcacd737b693fd84a0a))
- **installer:** 0.2.1 fixes from the published-installer end-to-end run ([08dfa231](https://github.com/Slatebox/slatebox/commit/08dfa2314e2a95e686b5008e4186a85c68fac50f))

## [0.4.0] - 2026-11-25

### Added

- **suggestions:** a host's gate on suggestions.decide; retext a waiting note; undo can skip items ([cb27daea](https://github.com/Slatebox/slatebox/commit/cb27daea4f7dac95fd4dce906a1616309ad73871))
- **ai-control:** keys only in the backend, named providers, one model per part ([73f3691c](https://github.com/Slatebox/slatebox/commit/73f3691c8a2f9c1fc41666d4c444c9d681477474))
- **image:** team-address tunnel (cloudflared) in the one container, 0.2.0 ([e487ed5e](https://github.com/Slatebox/slatebox/commit/e487ed5e9b055ba272d15efed01c6c304acf7e5f))
- **cli:** one slatebox command with team addresses; slatebox-mcp keeps only its own bin ([a311547d](https://github.com/Slatebox/slatebox/commit/a311547d9c073785b8e2daa0f292af8c2fa2e33d))

### Fixed

- **agents:** review fixes for agents read and write ([28bc2774](https://github.com/Slatebox/slatebox/commit/28bc27741076bbe2c01f35c059de3d76249a46e6))
- **cli:** no personal-token shortcut for team addresses; MCP exec hint test names the bin it ran ([1aad6f64](https://github.com/Slatebox/slatebox/commit/1aad6f640bf34a37132f7efb86808e8a9b4f7811))

## [0.3.5] - 2026-11-24

### Added

- **agents:** create_presentation, a first-class action for Present's planner ([57a1258b](https://github.com/Slatebox/slatebox/commit/57a1258bf92a87ba2e20536c8aeb4ae54f8125e2))
- **boards:** Move anyway on pipelines, budgets, plans and nested boards (server, exec, dialog) ([a9095d73](https://github.com/Slatebox/slatebox/commit/a9095d73e6a58d33fece0b05cefc004c22538ab3))
- **enterprise:** carve out Cloud-only enterprise/ under its own license ([3d1e76e3](https://github.com/Slatebox/slatebox/commit/3d1e76e32024acbe08d91c01a13f2ab712c8f790))
- **agents:** live suggestions on the slate, kept or discarded right on the ghost; per-agent undo, roster, choreography (S1) ([98c39d08](https://github.com/Slatebox/slatebox/commit/98c39d08af0e13b0fb57c934ff87db4150b23cc6))
- **media:** video notes — paste a YouTube, Vimeo or Loom link, see its poster, play in place ([b24b5e07](https://github.com/Slatebox/slatebox/commit/b24b5e0788f140f7f9a2bdca1519324e497f2973))
- **undo:** first-class Undo and Redo on every slate, per person, with board steps and slates.undo/redo ([d8be3401](https://github.com/Slatebox/slatebox/commit/d8be3401d2238dc9f3f3e5e697adad37ae2a34d6))
- **shapes:** the custom shape pane searches Noun Project icons first, draws one shape with AI ([c76403a2](https://github.com/Slatebox/slatebox/commit/c76403a2a2ccb4766d6263a7d89453bea17e7ee2))
- **library:** library.* actions on every surface, with one permission matrix ([c237fa4e](https://github.com/Slatebox/slatebox/commit/c237fa4ebd1ebacba15401d3e293ff7adf4d5f4a))
- **ai-control:** S0 surface catalog and one follows table ([9bb337a8](https://github.com/Slatebox/slatebox/commit/9bb337a8df3025d0aacb3ea8f3744e7d5b453cc9))
- **ai-control:** S2 admin shell, audit trail for existing writes, reset and surface status ([a79b5de2](https://github.com/Slatebox/slatebox/commit/a79b5de259d0fbcc3481605e6de6f2552ed5baa2))
- **ai-control:** S3 providers, connections, models and prices in the DB ([42efeb30](https://github.com/Slatebox/slatebox/commit/42efeb30896f8b389eb2c00052596cbc03012a9b))
- **ai-control:** S4 bindings: chain, fallbacks, params, tools, limits, kill switches, versions ([171da785](https://github.com/Slatebox/slatebox/commit/171da785845ee80a794e0a26ef31d142b4ac7156))
- **ai-control:** S6 prompts tab: drafts, diff, test runs, eval gate, publish and rollback ([4b136ced](https://github.com/Slatebox/slatebox/commit/4b136ced202ed221f47d9c46110c0fc4d00bcb83))
- **boards:** say how a board looks in chat or exec, with no AI call ([aa2dfdc4](https://github.com/Slatebox/slatebox/commit/aa2dfdc43bfa91069b40e727961014ffe551fc3a))
- **install:** npx slatebox, the guided installer, and the install_slatebox prompt ([bde42bfe](https://github.com/Slatebox/slatebox/commit/bde42bfe7d8dc69dd50d8c66500fe6be8f66b5fd))
- **connectors:** one run per ask, one suggestion per answer, capped to what was asked; GitHub recipes ([78a8d035](https://github.com/Slatebox/slatebox/commit/78a8d035b7e8390ebf4c69dcce2077a37df39d2d))

### Removed

- remove themes (picker, library, generator slates, AI preference, theme rule in delete) ([06efd145](https://github.com/Slatebox/slatebox/commit/06efd1450f95bb3c18d13f338736815c2266e374))

### Fixed

- **decision-path:** a refused move is "Move anyway", never "your model cannot call tools" ([c4522f73](https://github.com/Slatebox/slatebox/commit/c4522f73ee53e8c6b7d8ec1e8cb356247407ac4f))
- **mcp:** exec is open world (openWorldHint true) ([87bd4ace](https://github.com/Slatebox/slatebox/commit/87bd4ace0875530a33efcff1375cd19d7d89511f))
- **integrate:** every method stays in the exec index; the shape notice stays first; video notes in the every-method test ([e77d6401](https://github.com/Slatebox/slatebox/commit/e77d6401daf0dfff93c1050fcf620b4f88ccff87))
- **media:** an agent's video note is a live suggestion; keeping it keeps the video ([bd005b05](https://github.com/Slatebox/slatebox/commit/bd005b054ec202ed6a33ef4b06bd1291bd7f3237))
- **agents:** only people keep suggestions; only an agent's owner lets it edit directly ([99f22cb9](https://github.com/Slatebox/slatebox/commit/99f22cb9434477067fc3ec5e00e759f8e740805a))
- **undo api:** an agent's slates.undo and slates.redo meet the rules its edits meet, never take back someone else's line, and a held undo names its edit ([a7f7a179](https://github.com/Slatebox/slatebox/commit/a7f7a179287d7ec468aa0e004ce5a2c8380e4b5f))
- **shapes:** icon outlines keep every point; pane trims dead picker, spends fewer searches ([9a6940b6](https://github.com/Slatebox/slatebox/commit/9a6940b6212b794231adccfbe9df870c47e560d5))
- **library:** the security review's findings, each held by a test ([0a944686](https://github.com/Slatebox/slatebox/commit/0a944686904dd74f0f8922f0559aeb2c961feb35))
- **describe:** the index gives each method the start of its summary ([eecb9738](https://github.com/Slatebox/slatebox/commit/eecb9738f09717fb0b8ebc3cd5ba93b6ce2b8a4d))
- **library on prod:** every exec method stays named in factual words; no theme fields; prod's copy wording ([1f7e6bfa](https://github.com/Slatebox/slatebox/commit/1f7e6bfa7ae7d77c72043f319ef6816966d0287e))
- **ai-control:** review fixes for S0-S4: person-only rule, kill switches, breaker, prices, UI ([19870e25](https://github.com/Slatebox/slatebox/commit/19870e25cbfe10a49d8dd4946f72842dd90251c6))
- **ai-control:** Off follows the follows chain, Changes tab in words, Off before the rate limit, console warnings ([2c9090d3](https://github.com/Slatebox/slatebox/commit/2c9090d3fda90ed1c5dc7738989ebdea41059fae))
- **library:** the version shown after approval is the stored publishedVersion ([7a4d327a](https://github.com/Slatebox/slatebox/commit/7a4d327a2f754e21b0c3485b43164fc3ced020b1))
- **ai-control:** S5/S6 review: rollback eval gate, pins, cache keys, audit, lint, served-now truth ([1af666f2](https://github.com/Slatebox/slatebox/commit/1af666f234312acd6d5623ba9f35fa95c733e380))
- **mcp:** install_slatebox links the install guide's troubleshooting section ([70e26117](https://github.com/Slatebox/slatebox/commit/70e261176440691fd0bf2b1c614c6fc97e783a73))
- **install:** commit the settings modules; install_slatebox off until npm publish; publish needs a digest pin ([83605135](https://github.com/Slatebox/slatebox/commit/83605135c5bbe72957088fcd2038387f3aa92239))

## [0.3.4] - 2026-11-24

Published to npm from a working tree whose version change was never committed, so no commit matches
its contents exactly and it is not tagged. Its changes are part of 0.3.5.

## [0.3.3] - 2026-11-24

### Changed

- Package, registry entry, READMEs and server instructions carry the new positioning ([eaa5c049](https://github.com/Slatebox/slatebox/commit/eaa5c0497e7981b4ac4b7e9af8a9cbe3b0dfed1d)).

### Fixed

- **mcp:** every tool has annotations.title, and tool descriptions say only what a tool does ([6b38bfbf](https://github.com/Slatebox/slatebox/commit/6b38bfbf4849fffd120f214f3a1551036a82c66e))

## [0.3.2] - 2026-11-23

### Added

- **exec:** presentations.get and presentations.setStyle for agents ([1e1dbba1](https://github.com/Slatebox/slatebox/commit/1e1dbba164603fdcabf8adc2e4a47dc9c9a5baa3))
- **agents:** parity with the Slates page and the comment drawer on every surface ([27bc6b19](https://github.com/Slatebox/slatebox/commit/27bc6b192ebb58ba5884538c0a814706131237a0))
- **agents:** agent teammates phase 1: agent tasks, the Slatebox agent, hand-offs between agents ([e8e00e63](https://github.com/Slatebox/slatebox/commit/e8e00e63f06f5ae98b4db5c37c9a6cd64c2576f3))
- **scopes:** slates:delete for deleting; drop the registry's cli field (owner decisions 2026-11-23) ([c429849f](https://github.com/Slatebox/slatebox/commit/c429849f496b8373ae57d1502e4db55e96049053))

### Fixed

- **workshops:** an empty note or a wordless add_card is a card named for the board ([99dd3041](https://github.com/Slatebox/slatebox/commit/99dd3041889539b3533d8156fa09638937e3fa55))
- **agents:** review findings: exact approvals, quoted notes, comment role, server @Slatebox, caps ([22ae3220](https://github.com/Slatebox/slatebox/commit/22ae3220b4783217d23eebe8962aed98ceb8ca85))

## [0.1.0] - 2026-07-16

First npm release of `slatebox-mcp`: read, add, update, delete, connect and arrange tools over the
authenticated Slatebox API (see 1.3.21 in the [app changelog](../../CHANGELOG.md)). It was published
from history that predates the public repository, so it is not tagged here.

[Unreleased]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.7...HEAD
[0.23.7]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.6...slatebox-mcp%400.23.7
[0.23.6]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.5...slatebox-mcp%400.23.6
[0.23.5]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.4...slatebox-mcp%400.23.5
[0.23.4]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.3...slatebox-mcp%400.23.4
[0.23.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.2...slatebox-mcp%400.23.3
[0.23.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.1...slatebox-mcp%400.23.2
[0.23.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.23.0...slatebox-mcp%400.23.1
[0.23.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.22.1...slatebox-mcp%400.23.0
[0.22.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.22.0...slatebox-mcp%400.22.1
[0.22.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.21.0...slatebox-mcp%400.22.0
[0.21.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.16...slatebox-mcp%400.21.0
[0.20.16]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.15...slatebox-mcp%400.20.16
[0.20.15]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.14...slatebox-mcp%400.20.15
[0.20.14]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.13...slatebox-mcp%400.20.14
[0.20.13]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.12...slatebox-mcp%400.20.13
[0.20.12]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.11...slatebox-mcp%400.20.12
[0.20.11]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.10...slatebox-mcp%400.20.11
[0.20.10]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.9...slatebox-mcp%400.20.10
[0.20.9]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.8...slatebox-mcp%400.20.9
[0.20.8]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.7...slatebox-mcp%400.20.8
[0.20.7]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.6...slatebox-mcp%400.20.7
[0.20.6]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.5...slatebox-mcp%400.20.6
[0.20.5]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.4...slatebox-mcp%400.20.5
[0.20.4]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.3...slatebox-mcp%400.20.4
[0.20.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.2...slatebox-mcp%400.20.3
[0.20.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.1...slatebox-mcp%400.20.2
[0.20.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.20.0...slatebox-mcp%400.20.1
[0.20.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.19.0...slatebox-mcp%400.20.0
[0.19.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.18.0...slatebox-mcp%400.19.0
[0.18.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.17.2...slatebox-mcp%400.18.0
[0.17.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.17.1...slatebox-mcp%400.17.2
[0.17.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.17.0...slatebox-mcp%400.17.1
[0.17.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.16.0...slatebox-mcp%400.17.0
[0.16.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.15.0...slatebox-mcp%400.16.0
[0.15.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.14.0...slatebox-mcp%400.15.0
[0.14.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.13.0...slatebox-mcp%400.14.0
[0.13.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.12.0...slatebox-mcp%400.13.0
[0.12.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.11.0...slatebox-mcp%400.12.0
[0.11.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.10.1...slatebox-mcp%400.11.0
[0.10.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.10.0...slatebox-mcp%400.10.1
[0.10.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.9.0...slatebox-mcp%400.10.0
[0.9.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.8.1...slatebox-mcp%400.9.0
[0.8.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.8.0...slatebox-mcp%400.8.1
[0.8.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.7.3...slatebox-mcp%400.8.0
[0.7.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.7.2...slatebox-mcp%400.7.3
[0.7.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.7.1...slatebox-mcp%400.7.2
[0.7.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.7.0...slatebox-mcp%400.7.1
[0.7.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.15...slatebox-mcp%400.7.0
[0.6.15]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.14...slatebox-mcp%400.6.15
[0.6.14]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.13...slatebox-mcp%400.6.14
[0.6.13]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.12...slatebox-mcp%400.6.13
[0.6.12]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.11...slatebox-mcp%400.6.12
[0.6.11]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.10...slatebox-mcp%400.6.11
[0.6.10]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.9...slatebox-mcp%400.6.10
[0.6.9]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.8...slatebox-mcp%400.6.9
[0.6.8]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.7...slatebox-mcp%400.6.8
[0.6.7]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.6...slatebox-mcp%400.6.7
[0.6.6]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.5...slatebox-mcp%400.6.6
[0.6.5]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.4...slatebox-mcp%400.6.5
[0.6.4]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.3...slatebox-mcp%400.6.4
[0.6.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.2...slatebox-mcp%400.6.3
[0.6.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.1...slatebox-mcp%400.6.2
[0.6.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.6.0...slatebox-mcp%400.6.1
[0.6.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.5.3...slatebox-mcp%400.6.0
[0.5.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.5.2...slatebox-mcp%400.5.3
[0.5.2]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.5.1...slatebox-mcp%400.5.2
[0.5.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.5.0...slatebox-mcp%400.5.1
[0.5.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.4.1...slatebox-mcp%400.5.0
[0.4.1]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.4.0...slatebox-mcp%400.4.1
[0.4.0]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.3.5...slatebox-mcp%400.4.0
[0.3.5]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.3.3...slatebox-mcp%400.3.5
[0.3.3]: https://github.com/Slatebox/slatebox/compare/slatebox-mcp%400.3.2...slatebox-mcp%400.3.3
[0.3.2]: https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp%400.3.2
