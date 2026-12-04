<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Application Server

# Application Server: components

It serves the app, its methods and its API.

[Open the live slate](https://app.slatebox.com/canvas/376a4b7f2e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Live Collaboration Service"]
  subgraph ga_543y6tekcjko["Application Server [Meteor on Node]"]
    ga_dfz526xkxquy["Live Voice and Metering<br>3 modules ›"]
    ga_hwfpbortj3dw[/"Shared API Code"/]
    ga_intxbbb2poqb["AI Agents and Control"]
    ga_kij7xmd5inm5["Recipes Engine<br>3 modules ›"]
    ga_l3jpm6vs4ygr("Usage and Voice<br>3 modules ›")
    ga_l5uqkgknuqwk["Enterprise Integrations"]
    ga_mnvkkcjsvsyi["Platform Security and Admin<br>8 modules ›"]
    ga_oqp5c77knq3y["Recipes and Templates<br>12 modules ›"]
    ga_sapxdgd2sdxk["Accounts and Identity"]
    ga_wdveqj5iejtf["Diagrams and Architecture<br>7 modules ›"]
    ga_wyv5vl6vh2pi[/"Core Server and Methods"/]
  end
  ga_b7zmjkul2w3n["Cloud services"]
  ga_dt4nsc42i5oy["Work Tools"]
  ga_eqresjlaffil["Model Providers"]
  ga_grdjte5oa7ao["Request Router<br>[caddy]"]
  ga_qkdv433onqxk["Video Call Services"]
  ga_rhv4wnbz5f5f["Browser Application<br>[Meteor client]<br>10 components ›"]
  ga_sdgyot4mqbhf["Other Outside Services"]
  ga_wzafgueqy2b7[/"Smaller Code Parts<br>[slatebox-mcp]<br>7 components ›"/]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_grdjte5oa7ao -->|"routes pages and methods [HTTPS]"| ga_543y6tekcjko
  ga_intxbbb2poqb -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_hwfpbortj3dw
  ga_sapxdgd2sdxk -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_sapxdgd2sdxk -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_sapxdgd2sdxk -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_wdveqj5iejtf -->|"uses"| ga_wyv5vl6vh2pi
  ga_wyv5vl6vh2pi -->|"uses"| ga_hwfpbortj3dw
  ga_wyv5vl6vh2pi -->|"uses"| ga_intxbbb2poqb
  ga_wyv5vl6vh2pi -->|"uses"| ga_l3jpm6vs4ygr
  ga_wyv5vl6vh2pi -->|"uses"| ga_mnvkkcjsvsyi
  ga_wyv5vl6vh2pi -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_543y6tekcjko
```

## Parts

- **Core Server and Methods** (Meteor on Node): Runs the main Meteor server with core methods, actions and shared server utilities for boards, projects and everyday app features.
- **Accounts and Identity** (Meteor on Node): Handles user accounts, sign-in, single sign-on, OAuth, social login, profiles and team address provisioning.
- **AI Agents and Control** (Meteor on Node): Provides AI agents, prompts, execution controls, MCP tool access and enterprise agent policies.
- **Usage and Voice** (Meteor on Node): Tracks usage and allowances and supports voice metering, relay and walkthrough transcription.
- **Diagrams and Architecture** (Meteor on Node): Imports diagrams and creates, renders and exports infographics, Mermaid diagrams and presentation visuals.
- **Shared API Code** (Meteor on Node): Provides shared common code and library slate definitions used across the app.
- **Live Voice and Metering** (Meteor on Node): Supports enterprise live collaboration sessions, Zoom integration, speech transcription and synced cards.
- **Enterprise Integrations** (Meteor on Node): Connects enterprise servers to external clouds, hubs, evidence providers and Slack.
- **Recipes Engine** (Meteor on Node): Runs the server-side recipe engine, vendor connections and webhook handling that generate boards from external sources.
- **Recipes and Templates** (Meteor on Node): Contains individual integration recipes that sync and render boards from GitHub, Slack, Google, Linear and architecture sources.
- **Platform Security and Admin** (Meteor on Node): Covers platform administration, auditing, attestations, link protection, self-hosting, mobile links, updates and team export.

## Drill into

- [Core Server and Methods modules](../modules/core-server-and-methods.md): Runs the main Meteor server with core methods, actions and shared server utilities for boards, projects and everyday app features.
- [Usage and Voice modules](../modules/usage-and-voice.md): Tracks usage and allowances and supports voice metering, relay and walkthrough transcription.
- [Diagrams and Architecture modules](../modules/diagrams-and-architecture.md): Imports diagrams and creates, renders and exports infographics, Mermaid diagrams and presentation visuals.
- [Shared API Code modules](../modules/shared-api-code.md): Provides shared common code and library slate definitions used across the app.
- [Live Voice and Metering modules](../modules/live-voice-and-metering.md): Supports enterprise live collaboration sessions, Zoom integration, speech transcription and synced cards.
- [Recipes Engine modules](../modules/recipes-engine.md): Runs the server-side recipe engine, vendor connections and webhook handling that generate boards from external sources.
- [Recipes and Templates modules](../modules/recipes-and-templates.md): Contains individual integration recipes that sync and render boards from GitHub, Slack, Google, Linear and architecture sources.
- [Platform Security and Admin modules](../modules/platform-security-and-admin.md): Covers platform administration, auditing, attestations, link protection, self-hosting, mobile links, updates and team export.
