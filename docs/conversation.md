# Do everything by conversation

Anything you can do on a slate, you can also ask for in plain words. Type it in **Ask Slatebox**, or have
any outside agent (Claude, ChatGPT, Cursor and others) do it over MCP, exec or the REST API. Every way calls
the same action, under the same rules.

## The one rule: your click is the consent

An agent never signs in or consents for you, and it sends something outside Slatebox only when you approve it or
gave it permission to. When a step needs you, the agent brings you to it:

- **Connecting** a tool: the agent shows a **Connect** card, or gives you a connect link
  (`/integrations?connect=<tool>` for a tool from the gallery). You sign in and approve, in your own window.
- **Outward writes** (Save to Canva, Google Drive, Gamma, a compliance tool): the agent prepares the card and
  shows what is sent and where it lands. It is sent when you approve it, or when an agent you gave that permission does.
- **Destructive steps** (delete a slate, restore an older version, disconnect a tool): the agent is told to ask you
  first. Only you can delete a slate for good or empty the trash.
- **Your camera, microphone and screen** (a huddle, a walkthrough, presenting here): always your click.

## What to say

Ask Slatebox learns these phrasings as each part rolls out (conversational parity, December 2026). An outside
agent can use the matching MCP tool now. Tools marked *Cloud* run on Slatebox Cloud and on any install with the
enterprise module; the full list is in [Agent tools on Slatebox Cloud and enterprise installs](agent-tools-cloud.md).

| You say | You see | MCP tool |
|---|---|---|
| "Connect to PostHog" | A Connect card with the sign-in button | `get_connect_link` (rolling out), `list_agent_gallery` *Cloud* |
| "What's connected?" | Your connected tools | `list_integrations` *Cloud* |
| "Invite GitHub onto this slate" | An invite card: the agent and what it may see | `invite_integration_to_slate` *Cloud* |
| "Disconnect Notion" | A confirm card | `remove_agent` *Cloud* |
| "Import from Canva" | A picker with your Canva designs; pick one to bring it in | `list_canva_designs`, `import_canva_design` *Cloud* |
| "Import my Miro board" | A picker with your Miro boards | `list_miro_boards`, `import_miro_board` *Cloud* |
| "Turn yesterday's Zoom call into a slate" | A picker with your recent meetings | `list_zoom_meetings`, `import_zoom_meeting` *Cloud* |
| "What can I import here?" | The Import menu's entries | `list_place_actions` with `place: "import.from"` *Cloud* |
| "Export to Canva", "Save to Google Drive" | A Save to card: what is sent, where it lands, your Save button | `list_place_actions` with `place: "export.saveTo"`, then `run_place_action` *Cloud* |
| "Export as PDF" (PNG, SVG, PowerPoint, draw.io, Excalidraw, Mermaid) | A download card | `export_slate`, `export_presentation`, `export_mermaid` |
| "Make a presentation", "Present to everyone" | A preview, then Start, Next and End | `create_presentation`, `start_live_presentation` |
| "Let people join by phone", "Ask the room: ..." | A room card with the code and QR | `open_room`, `ask_the_room` |
| "Start a vote", "Set a 5 minute timer" | A vote or timer card | `start_vote`, `set_timer` |
| "Start a private ideas round" | A private round card | `start_private_round`, `reveal_private_round` |
| "Bind this note to a Linear issue" | A bind card | `bind_card`, `sync_cards` *Cloud* |
| "Send this to Drata" | A send card with the signed-off version (you send it) | `evidence_destinations` *Cloud* |
| "Pause my recipes", "Run the release recipe now" | A recipe status card | `recipes_pause`, `recipes_run`, `recipes_list` *Cloud* |
| "Show older versions", "Restore Tuesday's version" | A versions picker, then a confirm card | `list_slate_versions`, `restore_slate_version` |
| "Share with ana@example.com as an editor", "Make it private" | A share card (making it public asks first, and is your click) | `create_slate_invite`, `revoke_slate_invite` |

With notes selected, "Copy these three to my Launch slate" shows your slates of that name; press one and the notes, with the
lines between them, are there. (For an agent: `slates.takeNotes` in exec and on the API.)

## Outside agents

Point any MCP client at hosted MCP (`https://app.slatebox.com/mcp`) or run the `slatebox-mcp` package with
your token. The package asks your Slatebox what it serves at start (`GET /api/v1/client.json`, a public read
that never carries your token), so it lists the integration tools wherever your Slatebox runs them. From a
terminal, `slatebox describe --served` lists the same.

The server tells every agent: *Integrations are conversational: ask for a connect link; the person approves.
Consent and outward writes are their click.*

### Example: an outside agent builds a course

Course building has been conversational over MCP from the start, and it is the pattern every integration
follows: the agent talks, the person decides.

1. `start_course_build` with a topic. The answer is the first interview question.
2. `answer_course_interview` for each answer the person gives.
3. `keep_course_section`, `revise_course_section` or `discard_course_section` as the person reviews.
4. `make_course_preview` to see it as a learner would.
5. `publish_public_course` when the person says to publish.

The same steps work from the command line (`slatebox course start "Intro to SQL"`, and so on).

## For contributors: the parity guard

`scripts/conversational-parity.table.mjs` is one table with a row for every UI action: its registry action,
its Ask Slatebox intent, the card it answers with, its MCP tool, or a person-only reason and the handoff that
brings the person to the click. `node --test scripts/conversational-parity.test.mjs` fails when a new
integrations card or menu entry has no row, when a row has no plan, or when a row names an action or MCP tool
that does not exist. Rows still being built are marked `pending` and listed, not failed.
