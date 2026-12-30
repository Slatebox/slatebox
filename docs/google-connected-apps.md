# Google: Gemini and Gemini Enterprise

`POST /mcp/google` is a smaller MCP address for Google's products. It is off until an administrator of the
server turns it on. This page says what it serves, how to turn it on, and which of Google's rules each choice
comes from. Google's pages were read on December 21 and 22, 2026.

## Turning it on

In the server's settings (`web/app/settings.example.json` has each one with its note):

| Setting | What it does | Off means |
| --- | --- | --- |
| `mcp.google.enabled: true` | Serves `/mcp/google` and its sign-in metadata at `/.well-known/oauth-protected-resource/mcp/google` | Both addresses do not exist, and no token can be made for them |
| `oauth.basicClientAuth: true` | `/oauth/token` and `/oauth/revoke` also take a client's id and secret as HTTP Basic, and the metadata says so | A client secret goes in the request body only |
| `mcp.domainChallenges.google` | Serves Google's domain token at `/.well-known/google-connected-apps` as JSON | 404 |

The settings are read when the server starts. `/mcp` and `/mcp/apps` list the same tools with any of these on or off
(`scripts/mcp-lists-unchanged.test.mjs` holds them to recorded hashes).

## What it serves

Thirteen tools (`web/app/server/mcp/google.mjs`), each one of `/mcp`'s typed tools underneath, so it meets the
same checks, holds, limits and activity log:

| Reads | Changes |
| --- | --- |
| `list_slates`, `get_slate`, `export_mermaid` | `create_flowchart`, `create_mind_map`, `create_mermaid_diagram`, `copy_slate`, `add_notes`, `change_notes`, `connect_notes`, `disconnect_notes`, `remove_notes`, `undo_my_edit` |

It takes two permissions, `slates:read` and `slates:write`. A sign-in that asks for more is given those two and the
rest is left out ([Signing in](#signing-in)).

**Edits wait for a person.** Where a server shows an agent's edits as suggestions (Slatebox Cloud always does), an
edit made here is on the slate for everyone to see, but it is saved only when a person chooses Keep. The answer says
`"outcome": "suggested"`, or `"unchanged"` when the slate was already so. New slates and copies are saved at once, and
are private. The record of a suggestion is deleted after 7 days, kept or not.

**Undo takes back the last edit, and only that one.** `undo_my_edit` puts the slate back as it was before this
connection's last edit, and its `tookBack` names what went: after a new color on one of three notes that still wait,
the color goes back and the three notes stay. An edit saved at once, on a server whose people let the connection edit
directly, is put back by another save. What a person kept is theirs to undo. When only something else could go back
(someone already kept or discarded the last edit, or part of it, or the notes changed more than 20 times), the answer
is `confirmation_required`, and its reason says what would go. An edit that changed nothing is not one to undo.

**A saved edit can start a recipe or a synced card.** No tool here starts one, and none reaches an agent. But when
someone turned on a recipe that watches a slate, any saved edit of that slate starts it, one made here included, once
it is saved. As the person who set it up chose, a recipe may use a model, read the tools they connected and change
slates in its project. Outside Slatebox it may open a pull request on GitHub or commit straight to a branch there, the
default branch included, and post in a Slack channel. It asks that person before a pull request, a commit or a Slack
message, unless they let it go ahead on its own. It may also send what each run did to a web address they or a manager
of the project added; that never holds the words on a note, and goes out without asking each time. Synced cards
likewise compare the slate's cards with their Linear issues after a saved edit; the tools here cannot move a card. Say
so to Google (`scripts/mcp-google-recipes.test.mjs` shows each case, and fails when a recipe can do something this
list leaves out).

| Left out or done differently | Google's rule |
| --- | --- |
| No `exec` and no `describe`; `edit_slate`'s open plan is five plain tools instead | Every tool is declared; no dynamic discovery and no generic dispatcher ([policy](https://developers.google.com/connected-apps/connected-apps-policy)) |
| No `ask_agent`, presentations, courses or comments (a comment that starts with "@Slatebox" asks the Slatebox agent) | An app must not act as a proxy for, connect to, or carry messages to agents that act on their own (policy). Recipes are the open question: see above |
| Every tool that changes something says `destructiveHint: true`, creating included | "Declare destructiveHint: true on state-changing, write, or destructive actions" ([standards](https://developers.google.com/connected-apps/mcp/server-optimization)) |
| No field for the person's own words, such as `userMessage` | Never collect prompts or the conversation (policy) |
| No tool speaks of another, and no answer tells the caller what to do | No rules about other tools, no instructions in answers (policy) |
| Answers are JSON text; no `structuredContent`, no pictures, no prompts or resources | `structuredContent` is not supported (standards) |
| Refusals the caller can correct are text; the rest are Google's error codes, such as `-32300` for a limit | [Error handling](https://developers.google.com/connected-apps/mcp/server-optimization#mcp-error-handling) |

A flowchart's name is saved as given, on one line; an arrow in it is saved as "to", since an arrow draws a path. The
answer names the slate as it was saved.

Removing notes or lines is still held for the person, as everywhere: the answer is `confirmation_required`, and
the same call goes through with its `confirm` and `idempotencyKey`.

A listing keeps the tools it was registered with. Change the list only together with a new version of the listing.

## Signing in

- **Tokens.** One made for `/mcp/google` works there only. One made for `/mcp` works there too, because Gemini
  Enterprise names no `resource` unless its administrator adds one. A personal token works as well.
- **Permissions.** Google's [sign-in guide](https://developers.google.com/connected-apps/mcp/oauth) says its console reads
  the permissions from `scopes_supported`, and the server's metadata lists every permission Slatebox has. So a request
  for `/mcp/google` that asks for more is given reading and editing only, never more and never an error, and the token
  answer's `scope` says so (RFC 6749 §3.3). A request that names no address but returns to one of Google's own redirect
  addresses is treated the same, its token is for `/mcp`, and Slatebox never offers to add sharing or deleting to it later.
  Every other client's sign-in is as it was.
- **Registering.** A client that registers with Google's redirect addresses only, and names `openid`, `email` or `profile`,
  is registered with the permissions Slatebox knows, and the answer's `scope` says which. Slatebox has none of those three.
  Any other unknown permission is refused, as it is for everyone.
- **HTTP Basic** follows [RFC 6749 §2.3.1](https://www.rfc-editor.org/rfc/rfc6749#section-2.3.1)
  (`web/app/server/oauth/basic-auth.mjs`). The id and secret are form-urlencoded, then base64 encoded. A wrong secret,
  an unknown client and an unreadable header get the same 401 `invalid_client`. A secret in the header and the
  body, or two different clients, is 400 `invalid_request`. PKCE is required as before.
- **Refresh.** Google asks a server to return the same refresh token and extend it. A client of Google's with a
  secret gets that: the token stays and lasts 30 days from its last use, and it is useless without the
  secret. A client with no secret gets a new refresh token each time, as everywhere.

## Checking it

`scripts/mcp-google.test.mjs` signs in and calls the tools over HTTP the way each product does:
Gemini Enterprise (Basic, PKCE, its redirect address) and the Gemini app (self-registration, Google's redirect).
`scripts/mcp-google-undo.test.mjs` takes back one edit after another. `scripts/mcp-google-recipes.test.mjs` shows what a saved edit starts. `scripts/oauth-basic-auth.test.mjs` covers wrong, mixed and missing credentials.
