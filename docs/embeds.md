# Embeds: a live slate in Notion, Confluence, Jira and any web page (oEmbed)

Paste a slate or presentation link into a tool that reads oEmbed, and it shows the live slate in a
frame. The slate is read-only in the frame and fitted to it, and it updates as people edit. It is
free on every plan and on every self-hosted server.

## What embeds

An embed shows what anyone with the link already sees when signed out, and only when that is
view-only. Nothing more.

| Link | Embeds? |
| --- | --- |
| A public slate (`/canvas/<id>`) | Yes |
| An unlisted slate's view-only link (`/canvas/<link key>`, or its address when it has one general link) | Yes, as that same link |
| A link that lets anyone who has it comment or edit | No (403 `not_embeddable`, to anyone: make a view-only link) |
| A drive link (`/canvas/<id>?p=<key>`) | Not as a drive link. If the slate's own address opens view-only, it embeds as that address |
| A published presentation (`/present/<id>`) | Yes, its player |
| A private slate, or a slate's address that needs an invitation | No |
| A slate with no published presentation, at `/present/<id>` | No |
| A map of a public GitHub repository (`/map/<owner>/<repo>`) | By its own frame, `/map/<owner>/<repo>/embed` (the code is on its page); it has no oEmbed answer. See [repo-maps.md](repo-maps.md) |

The rule is the slate's own open rule (`web/app/server/common/slate-open-role.mjs`), asked for
nobody signed in and answering view-only (`READ`), and the `/present` page's rule (`publishedDeckOf` in
`web/app/server/methods/presentations.js`). The frame loads the same link that was pasted, so an
embed never reaches further than the link. The frame is read-only only in the browser, so a link
that lets people comment or edit never embeds: a reader could open it without `/-/embed`. Make a slate private again, or withdraw the
presentation, and the frame stops showing it at once (the frame opens the slate under its own
rule). An oEmbed answer may be kept for a minute, its `cache_age`.

A link that does not embed answers 404 to a signed-out reader, the same as a link to nothing, so
the endpoint never says that a private slate exists. A token that may open the slate gets 403
`not_embeddable` with the reason (`details.reason`: `private`, `unlisted`, `no_deck`), so an agent
can fix it: turn on a view-only unlisted link (`slates.issueInvite` with role `read`) and embed
that link, make the slate public in Share, or publish a presentation. When an unlisted slate's
address needs its link (it has more than one grant), the answer names that link in
`details.link`. A link that opens for anyone but is not view-only (`editable`), or a drive link
(`drive_link`), is explained to anyone, since anyone with the link opens it.

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| oEmbed core | `web/app/server/oembed/core.mjs` | Reads a link, applies the rule, builds the answer, the discovery `<link>` and `get_slate`'s addresses |
| Meteor side | `web/app/server/oembed/meteor.js` | The stores: the open rule for nobody, the published deck, this server's address |
| `embeds.get` action (`GET /api/v1/oembed`, MCP tool `get_embed`, exec `slatebox.embeds.get`) | `web/app/server/actions/embeds-get.mjs` | The oEmbed endpoint |
| Discovery | `web/app/server/startup.js` | Adds `<link rel="alternate" type="application/json+oembed">` to the head of a slate or presentation page that embeds |
| `get_slate` | `web/app/server/slate-read.mjs` | Adds `embedUrl` and `oembedUrl`, or nulls when the slate does not embed |

The frame for a slate is the canvas's embed view, `/canvas/<link>/-/embed`: the slate drawn
read-only, fitted, without the app's bars, and kept live through the relay. The frame for a
presentation is its player, `/present/<id>`.

### The endpoint

```
GET /api/v1/oembed?url=<link>&format=json[&maxwidth=N][&maxheight=N]
```

No token is needed. The answer is oEmbed 1.0, type `rich`:

```json
{
  "version": "1.0",
  "type": "rich",
  "provider_name": "Slatebox",
  "provider_url": "https://app.slatebox.com",
  "title": "Team retro",
  "html": "<iframe src=\"https://app.slatebox.com/canvas/abc/-/embed\" title=\"Team retro (Slatebox slate)\" width=\"800\" height=\"500\" ...></iframe>",
  "width": 800,
  "height": 500,
  "cache_age": 60,
  "url": "https://app.slatebox.com/canvas/abc",
  "embed_url": "https://app.slatebox.com/canvas/abc/-/embed",
  "kind": "slate"
}
```

- A slate is 800 by 500 and a presentation 960 by 540. `maxwidth` and `maxheight` shrink the frame
  and keep its shape.
- A published presentation also has `author_name` and its share picture (`thumbnail_url`,
  `thumbnail_width`, `thumbnail_height`).
- `url`, `embed_url` and `kind` are Slatebox's own keys. oEmbed allows extra keys.
- `format=xml` answers 501. Parameters the endpoint does not know (WordPress's `dnt`, a JSONP
  `callback`, `lang`, `theme` and others) are ignored, as oEmbed asks. A `maxwidth` or `maxheight`
  of 0, below 0 or not a whole number counts as no limit.
- A signed-out answer may be cached by browsers and shared caches and read from any origin. Signed-out
  calls are limited per address, like every public read of the API.

### For agents

- `get_slate` returns `embedUrl` (the frame's address) and `oembedUrl` (this endpoint for the
  slate's address, or its general view-only link when the address needs one). Both are null when
  the slate is private or its links let people comment or edit. `embed` is something else: the
  published picture of the board. A script's result prints both.
- `get_embed` (exec `slatebox.embeds.get({ url })`) returns the embed code for any link, so an
  agent can paste a slate into a page it is writing.

## Where it shows up

| Tool | How |
| --- | --- |
| Any page that reads oEmbed discovery (WordPress, Ghost, Discourse and others) | Paste the link. |
| Notion, Confluence, Jira, Trello and other tools that use Iframely or Embedly | Paste the link. Rich embeds may need Slatebox listed with them first (see below). Until then, Notion's **Embed** block and Confluence's **Iframe** macro take the `embed_url` (or the `html`) directly. |
| Any web page | Paste the `html` from `get_embed` or the endpoint. |

## Owner steps (outward, not done by the build)

These are submissions to outside services. They need the owner, and none has been sent.

1. **Iframely.** Ask Iframely to add Slatebox as a rich provider, so Notion and other Iframely
   readers show the frame and not only a link card. Iframely reads our oEmbed discovery already;
   the request is for the `rich` frame to be allowed. Send the endpoint
   (`https://app.slatebox.com/api/v1/oembed`), the URL patterns (`https://app.slatebox.com/canvas/*`,
   `https://app.slatebox.com/present/*`) and two sample public links.
2. **Notion.** Notion embeds through Iframely. After Iframely lists Slatebox, check a pasted link
   in Notion. If Notion still shows a bookmark, ask Notion's embed support to allow
   `app.slatebox.com` frames.
3. **Embedly** (Confluence Cloud's link cards and some others). Submit the same endpoint and URL
   patterns through Embedly's provider form.
4. **oembed.com provider list.** Open a pull request to the `iamcal/oembed` repository adding
   `providers/slatebox.yml` with the endpoint and the two URL schemes. Many readers load this list.

Self-hosted servers answer on their own address. Their links embed in any tool that reads oEmbed
discovery. The lists above name Slatebox Cloud's address only.
