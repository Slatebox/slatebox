# Slatebox App Documentation

Welcome! This documentation provides technical details, architectural insights, process flows, and usage guides for the Slatebox application, maintained with AI assistance following the contribution guidelines.

## Getting Started

- **[Contribution Guidelines](CONTRIBUTING_DOCS.md):** Learn how to generate and update documentation using the AI assistant.

## Key Documentation Areas

- **Architecture:** High-level concepts, patterns, decisions.
- **Features:** End-to-end descriptions of user-facing features.
  - [The free agent allowance on Slatebox Cloud](free-agent-allowance.md) (a few agent requests a day for everyone, guests included: how many, the caps, the words people see, the admin settings)
  - [The next step, and how often it is taken](paid-funnel.md) (the chat's way on past the free allowance, the Business notices, agents' `details.next`, and the counts in Admin › Growth)
  - [Slatebox Live: the agent that builds a slate from a call](live.md) (listening to calls, Zoom, privacy, settings)
  - [Sharing safety](sharing-safety.md) (a password and an end date on a slate's link, and the 30-day trash; free for everyone)
  - [Links anyone can open](shared-links.md) (one lasting link per slate, only after its owner's yes: the page, the picture files and the presentation, off everywhere at once)
  - [Reporting a slate](slate-reports.md) (report a slate, block its owner, and the administrators' queue; off until you turn it on)
  - [Do everything by conversation](conversation.md) (Ask Slatebox phrasings, the matching MCP tools, and why consent and outward writes stay your click), [Every method an agent can call](agent-tools.md) (generated: the open-source app's, by area), [Agent tools on Slatebox Cloud and enterprise installs](agent-tools-cloud.md) (generated: the integration, recipe and Live tools hosted MCP serves), and [The connector's tools](connector-tools.md) (generated: every tool on `/mcp/apps`, marked read, write or sensitive write)
  - [Recipes](recipes.md) (and [building your own](recipes.md#build-your-own-recipe)), [The library](library.md), [Projects](projects.md), [Classes and school rosters](classes.md), [Integrations](integrations.md) (and [SharePoint and OneDrive](sharepoint.md)), [Canva](canva.md), [Webhooks](webhooks.md)
  - [Maps of public GitHub repositories](repo-maps.md) (paste a repo at `/map` and see its architecture, with no account; the README badge, the embed, settings, limits, and taking a repository out)
  - [The architecture GitHub Action](architecture-action.md) (a diagram of each pull request's architecture change, with an optional review check)
  - [LMSs: opening Slatebox from Canvas, Moodle and others (LTI 1.3)](lti.md) (Dynamic Registration or by hand in Admin › Integration apps, the content picker, class lists, grades; what Slatebox checks)
  - [Zapier and Make: the server side](zapier.md) (how Zapier and Make sign in, and the API they call)
  - [Security architecture on a slate](security-architecture.md) (typed notes and lines, trust boundaries, STRIDE, the threat model, CRA Annex VII and FDA templates)
  - [One-click Slatebox](self-host-one-click.md) (cloud servers, DigitalOcean, AWS, Akamai, Vultr, hosting platforms and home server stores: each target, its checks, and the owner steps to make it live)
  - [Install registration](install-registration.md) (opt-in: what the installer sends, the Cloud endpoint, removal, retention)
  - [Anonymous install count](install-telemetry.md) (on by default, off with --no-telemetry: exactly what is sent, what is kept, every off switch)
  - [Dot voting and the shared timer](voting.md) (Vote and timer on the canvas, the rules agents vote by too, hidden until the reveal, `votes.*` and `set_timer`)
  - [Private ideas](private-ideas.md) (Private ideas on the canvas: everyone writes alone, ideas revealed together as notes, without names by default; `ideas.*`, `start_private_round`, `reveal_private_round`)
  - [Knowledge checks](knowledge-checks.md) (Slatebox Learn: a quiz board graded on the server, answers kept apart from the board; `learn.*`, `start_check_attempt`, `submit_check`)
  - [Courses](courses.md) (Slatebox Learn: a project's path of slates taken in learn mode, progress, publishing a version; `set_course`, `get_course_progress`, `publish_course`)
  - [Walkthroughs](walkthroughs.md) (your voice over a slate's presentation, played back with the slate moving; transcript, chapters and summary; `walkthroughs.*`, `get_walkthrough`)
  - [Disconnecting an app](disconnecting-an-app.md) (what goes with a connected app and what stays, when, off until you turn it on, and the settings for records with no end date)
  - [Send feedback](feedback.md) (the button in every Slatebox, Ask Slatebox and `send_feedback`, Admin › Feedback, what a self-hosted install sends and how to turn it off)
  - [Embeds](embeds.md) (a live slate in Notion, Confluence, Jira and any web page: oEmbed, discovery, what embeds, owner steps)
  - [Making a design](designs.md) (invitations, flyers, posters, menus, cards, posts and stories: start, change by hand or by asking, share, download, what it costs), [Designs for agents](designs-for-agents.md) (`designs.*`), and [what you may use a design for](design-rights.md) (every font, drawing and picture source with its license)
  - [Cut out a photo](cut-out.md) (what it does, turning it on, the files it needs, what it is good and bad at)
  - [Fonts](fonts.md) (every font is a file Slatebox serves; the font shelf, licenses, and where the files can live)
  - [Export: PDF, PNG, SVG and PowerPoint](export.md) (the slate on one page or tiled, Letter or A4, PNG at 1x/2x/4x, a presentation's PDF or PowerPoint file with speaker notes; free, no mark; `export_slate`, `export_presentation` and `set_speaker_notes` for agents)
  - [A slate in 3D](3d-slates.md) (thickness, holes, a real size, every file and what it was checked with, `solids.*` for agents) and [presenting in 3D](3d.md)
  - [A presentation that plays by one clock](presentation-timetable.md) (its timetable: steps, captions, scenes and sound by the second; how it is checked, stored and played; [First light](examples/first-light/README.md) is a whole one, and how to save it on a server)
  - [The slate in the conversation](mcp-apps.md) (show_slate's MCP Apps view, its view tokens and its security)
  - [Mermaid in and out](mermaid.md) (every kind read: flowchart, mind map, Gantt, class, state, ER, C4, architecture; a kanban as a team board, a quadrant chart as an impact × effort board; class, state and ER export)
  - [Signed-off diagram versions](signed-off-versions.md) (Mark as reviewed, the check page, evidence bundles, draw.io, Visio and Lucid imports)
  - [The team agent policy](agent-policy.md) (what a team's admins let agents do: agent features, allowed outside agents, read-only tokens, model providers, blocked phrases; `policy_blocked`; the activity log)
  - [Slatebox for schools](education/README.md) (Share to Classroom, school sign-in a school has not approved yet, the [IT guide](education/school-it-allowlist.md), [student privacy](education/student-privacy.md) and the [data processing agreement draft](education/dpa-template.md))
  - [Evidence: sending signed-off diagrams to your compliance tool](evidence.md) (Vanta, Drata, Sprinto, Strike Graph, Oneleet and others; how to attach the file where a tool has no API)
- **Operations:**
  - [Launch-day runbook](launch-day-runbook.md) (what a first visit costs, what to watch during a launch, how to add capacity, the busy page and the load test)
  - [Share of voice](share-of-voice.md) (Admin › Overview: how often models name Slatebox, with web search and from memory; what is counted, failing providers, cited sites, how the model is chosen)
- **Flows:** Detailed walkthroughs of specific processes or data flows.
  - [AI Slate Generation](flows/ai-slate-generation.md)
- **Components:** Documentation for specific UI or backend components.

_(Browse the subdirectories or follow links within documents to explore. Diagrams are embedded or linked within relevant sections.)_
