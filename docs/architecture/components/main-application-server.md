<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Main application server

# Main application server: components

Serves the app, its methods and its API.

[Open the live slate](https://app.slatebox.com/canvas/99be7c66e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Real time sync"]
  subgraph ga_543y6tekcjko["Main application server [Meteor on Node]"]
    ga_55ldjxd4yrpa["Recipes and Automation<br>3 modules"]
    ga_6dtejch6skws["Accounts and sign-in<br>8 modules"]
    ga_gpgxer5rdozc("Rooms and projects<br>4 modules")
    ga_jgdkzyyttqph["Visual boards and diagrams<br>9 modules"]
    ga_kedqj4yp5q4b["Metering and audit<br>3 modules"]
    ga_l5uqkgknuqwk["Enterprise Integrations"]
    ga_llvtlcn75q52("Live rooms and voice")
    ga_nh7uxjbfl46g("Learning and classrooms<br>6 modules")
    ga_ui6322idj6vm["AI agents and usage"]
    ga_wyv5vl6vh2pi[/"Core server and methods<br>12 modules"/]
  end
  ga_b7zmjkul2w3n["Cloud services"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["Model providers"]
  ga_grdjte5oa7ao["Request router<br>[caddy]"]
  ga_qkdv433onqxk["Video calls"]
  ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>12 components"]
  ga_sdgyot4mqbhf["Other services"]
  ga_wzafgueqy2b7["Extra integrations<br>[n8n-nodes-slatebox, zapier-slatebox]<br>6 components"]
  ga_543y6tekcjko -->|"routes requests to"| ga_2bvxn4gkzayh
  ga_6dtejch6skws -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_6dtejch6skws -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_6dtejch6skws -->|"uses"| ga_wyv5vl6vh2pi
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_nh7uxjbfl46g -->|"uses"| ga_wyv5vl6vh2pi
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_wyv5vl6vh2pi
  ga_ui6322idj6vm -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_ui6322idj6vm -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wyv5vl6vh2pi -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_wyv5vl6vh2pi -->|"uses"| ga_jgdkzyyttqph
  ga_wyv5vl6vh2pi -->|"uses"| ga_kedqj4yp5q4b
  ga_wyv5vl6vh2pi -->|"uses"| ga_ui6322idj6vm
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_543y6tekcjko
```

As of Slatebox/slatebox @ 655f45b.

Main application server: Serves the app, its methods and its API. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links; also used: Main database.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, Speedometer by Rizalwale, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

Caddy icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Accounts and sign-in** (Meteor on Node): Handles sign-in, single sign-on, OAuth and social login, LTI and SCIM provisioning, profiles, registration, and self-hosted setup.
- **AI agents and usage** (Meteor on Node): Controls AI agents, prompts, execution, MCP tools, and agent reach, including the enterprise agent policy and AI method settings.
- **Learning and classrooms** (Meteor on Node): Runs courses and the classroom, tracks roster and class codes, and issues credentials and attestations.
- **Visual boards and diagrams** (Meteor on Node): Builds library decks, slates and presentations and creates infographics, architecture diagrams, Mermaid charts, and imported diagram files.
- **Rooms and projects** (Meteor on Node): Provides rooms, projects and team export for organizing collaborative work and its files.
- **Recipes and Automation** (Meteor on Node): Defines enterprise recipes and vendor integrations for GitHub, Slack, clouds, webhooks, and custom automation.
- **Enterprise Integrations** (Meteor on Node): Hosts enterprise server actions, Slack and Connect Hub connections, compliance evidence connectors, Kubernetes and cloud providers, team addresses, and cloud pairing.
- **Live rooms and voice** (Meteor on Node): Runs live enterprise sessions, Zoom and speech-to-text handling, and voice open, relay, and metering for meetings.
- **Metering and audit** (Meteor on Node): Tracks usage and metering allowances, records the audit chain and events, and guards links against abuse.
- **Core server and methods** (Meteor on Node): Contains the core Meteor server, its methods and actions, shared common code, migrations, mobile and update services, and instance information.

## Drill into

- [Accounts and sign-in modules](../modules/accounts-and-sign-in.md): Handles sign-in, single sign-on, OAuth and social login, LTI and SCIM provisioning, profiles, registration, and self-hosted setup.
- [AI agents and usage modules](../modules/ai-agents-and-usage.md): Controls AI agents, prompts, execution, MCP tools, and agent reach, including the enterprise agent policy and AI method settings.
- [Learning and classrooms modules](../modules/learning-and-classrooms.md): Runs courses and the classroom, tracks roster and class codes, and issues credentials and attestations.
- [Visual boards and diagrams modules](../modules/visual-boards-and-diagrams.md): Builds library decks, slates and presentations and creates infographics, architecture diagrams, Mermaid charts, and imported diagram files.
- [Rooms and projects modules](../modules/rooms-and-projects.md): Provides rooms, projects and team export for organizing collaborative work and its files.
- [Recipes and Automation modules](../modules/recipes-and-automation.md): Defines enterprise recipes and vendor integrations for GitHub, Slack, clouds, webhooks, and custom automation.
- [Enterprise Integrations modules](../modules/enterprise-integrations.md): Hosts enterprise server actions, Slack and Connect Hub connections, compliance evidence connectors, Kubernetes and cloud providers, team addresses, and cloud pairing.
- [Metering and audit modules](../modules/metering-and-audit.md): Tracks usage and metering allowances, records the audit chain and events, and guards links against abuse.
- [Core server and methods modules](../modules/core-server-and-methods.md): Contains the core Meteor server, its methods and actions, shared common code, migrations, mobile and update services, and instance information.
