# Library packages

A library package is one Slatebox library item (a smart component, a slate, a
presentation or a course) at one version, in one JSON file named
`<title>-v<version>.slatebox.json`. Slatebox Cloud and every self-hosted server
use the same format to share library items. The format is open (MIT), and any
tool may read or write it.

## Where packages come from

| Route | What it does |
| --- | --- |
| `GET /api/v1/library/catalog?kind&q&cursor` | Lists what a server shares, 50 items per page. Lists no content and no answers. Anyone may read it. Shared caches keep it for an hour, browsers for five minutes. |
| `GET /api/v1/library/package/{itemId}?version=n` | Returns one published item as a package. Drafts, hidden items, items in review, link-only courses, and a person's public course that the public gallery does not show yet (not yet indexable, or with a report open) answer 404. Items taken down answer 410 `withdrawn`. |
| `POST /api/v1/library/import` | Brings a package in: `{ package }`, or `{ remote: { itemId } }` for an item of the Slatebox library. Add `copy: true` to make your own copy at once. `publish: true` publishes it to everyone on the server and is for administrators only. |
| `GET /api/v1/library/remote` | Lists the Slatebox library as the server reaches it: live from Cloud, from a kept copy, or from the snapshot in the image. |

The same actions run through exec, MCP and the CLI: `packages.catalog`,
`packages.get`, `packages.import`, `packages.remote` and `packages.setSync`
(the administrator's switch, `POST /api/v1/library/sync`).

## The format (version 1)

```json
{
  "format": "slatebox-library-package",
  "version": 1,
  "item": { "kind": "course", "title": "…", "summary": "…", "category": "learn", "synonyms": [], "version": 3, "publishedAt": "…" },
  "source": { "origin": "https://app.slatebox.com", "itemId": "…", "version": 3, "url": "https://app.slatebox.com/library/…", "did": "did:web:slatebox.com" },
  "license": { "id": "CC-BY-4.0", "url": "https://creativecommons.org/licenses/by/4.0/" },
  "attribution": { "author": "…", "chain": [{ "origin": "…", "itemId": "…", "version": 3, "author": "…", "license": "CC-BY-4.0", "title": "…" }], "credits": [] },
  "content": { "kind": "course", "…": "the version's content, as library.get gives it" },
  "course": { "entry": { "…": "the course source: script, steps and answers" }, "compilerVersion": 1, "badge": {} },
  "assets": { "<sha256>": { "type": "image/png", "b64": "…" } },
  "digest": "sha256:<hex>",
  "proof": { "did": "did:web:slatebox.com", "kid": "key-2026", "alg": "Ed25519", "sig": "<base64url>" }
}
```

- **Kinds:** `component`, `slate`, `presentation` and `course`. Integrations
  and recipes never travel as packages.
- **License:** one of `CC-BY-4.0`, `CC-BY-SA-4.0` or `CC0-1.0`. A copy of a
  CC BY-SA item stays CC BY-SA.
- **Attribution:** every server a package passes through adds a link to
  `chain`. An imported item shows "Based on <title> by <author> (<origin>),
  <license>".
- **Pictures:** only uploaded raster pictures (PNG, JPEG, GIF or WebP) are
  carried, each at most 2 MB, and a whole package is at most 8 MB. The content
  refers to each picture as `sbx-asset:<sha256>`, and the importing server
  stores it again. SVG is never carried. Videos stay embed links with their
  credits.
- **Courses:** a course carries its source (`course.entry`), including the
  answers to its knowledge checks. The importing server compiles the course
  again with its own compiler and keeps the answers apart from its slates, as
  it does for its own courses. If `compilerVersion` is newer than the
  importing server's compiler, the import is refused with "Update this server".
  The catalog never lists answers.
- **Digest:** `sha256` of the canonical JSON (sorted keys) of every field
  except `digest` and `proof`.
- **Signature:** an Ed25519 signature over the digest string, made with the
  exporting server's certificate key. Check it against the DID document at
  `did:web` (`/.well-known/did.json`). Each self-hosted image carries a copy of
  Slatebox Cloud's DID document, so Cloud's signatures can be checked offline.
  A signature only says where a package came from. Every import is checked in
  full, signed or not.

## What an import does

1. Checks the package: format and version, kind, license, digest, picture
   sizes and hashes, and the signature when the signer is known.
2. Checks the content again as the server would check its own: secrets
   scrubbed, nothing of the author's own slate kept, boards checked by the
   engine, and a course compiled again.
3. Stores the pictures on this server.
4. Makes an item with origin `imported`, owned by the person who brought it
   in. It is their draft unless an administrator published it. It keeps
   `provenance.upstream`: origin, item, version, digest, author, license and
   when it was imported.
5. With `copy: true`, makes the person's own copy: a slate, a board, or for a
   course a project of their own.

A copy never changes by itself. **Get more from the Slatebox library** says
when the source has a newer version, and the person can copy that version as
a new copy.

## Badges

A course finished on a self-hosted server earns a badge that server issues,
signed with its own `did:web`. "Slatebox" issues only its own library courses,
and only on Slatebox Cloud. A server with no signing key issues a completion
record instead, which never reads as a verifiable badge.
