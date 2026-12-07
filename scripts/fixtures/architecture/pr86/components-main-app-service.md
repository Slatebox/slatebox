<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Main app service

# Main app service: components

Runs the main app and offers it to others.

[Open the live slate](https://app.slatebox.com/canvas/99be7c66e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Live sharing service"]
  subgraph ga_543y6tekcjko["Main app service [Meteor on Node]"]
    ga_55ldjxd4yrpa["Recipes and Automation<br>4 modules ›"]
    ga_jgdkzyyttqph["Visual boards and diagrams<br>10 modules ›"]
    ga_l5uqkgknuqwk["Enterprise Integrations<br>12 modules ›"]
    ga_llvtlcn75q52("Live rooms and voice")
    ga_m4qv6ejumj5c["Metering Audit and Export"]
    ga_nh7uxjbfl46g("Learning and classrooms<br>5 modules ›")
    ga_s76zha7e22oz("Platform Operations and Hosting")
    ga_ui6322idj6vm["AI agents and usage<br>6 modules ›"]
    ga_wyv5vl6vh2pi[/"Core server and methods"/]
    ga_zzfmun3mk6xq["Accounts and access"]
  end
  ga_b7zmjkul2w3n["Cloud services"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["AI services"]
  ga_grdjte5oa7ao["Request router<br>[caddy]"]
  ga_qkdv433onqxk["Video calls"]
  ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>10 components ›"]
  ga_sdgyot4mqbhf["Other services"]
  ga_wzafgueqy2b7[/"Smaller extra parts<br>[slatebox-mcp]<br>10 components ›"/]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_jgdkzyyttqph -->|"uses"| ga_wyv5vl6vh2pi
  ga_nh7uxjbfl46g -->|"uses"| ga_wyv5vl6vh2pi
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_wyv5vl6vh2pi
  ga_ui6322idj6vm -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_ui6322idj6vm -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_wyv5vl6vh2pi -->|"uses"| ga_m4qv6ejumj5c
  ga_wyv5vl6vh2pi -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wyv5vl6vh2pi -->|"uses"| ga_ui6322idj6vm
  ga_wzafgueqy2b7 -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_zzfmun3mk6xq -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_zzfmun3mk6xq -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_zzfmun3mk6xq -->|"uses"| ga_wyv5vl6vh2pi
```

## Parts

- **Core server and methods** (Meteor on Node): Runs the main Meteor server, shared code, business actions and client methods for projects, profiles, mobile, updates and installs.
- **AI agents and usage** (Meteor on Node): Controls AI agents, prompts, model bindings, agent reach, execution limits and MCP tools for agent services.
- **Learning and classrooms** (Meteor on Node): Provides courses and classroom services, course library content, certificates, attestations and verifiable credentials.
- **Visual boards and diagrams** (Meteor on Node): Builds diagrams, architecture views, infographics, Mermaid exports, presentations and library decks and slates.
- **Live rooms and voice** (Meteor on Node): Handles real-time rooms, live enterprise sessions including Zoom and speech-to-text, and voice relay.
- **Accounts and access** (Meteor on Node): Manages sign-in and access through SSO, OAuth, social and LTI login, rosters, SCIM provisioning, team addresses and cloud pairing.
- **Enterprise Integrations** (Meteor on Node): Provides the enterprise server platform with shared enterprise code, Connect Hub and Slack integration.
- **Recipes and Automation** (Meteor on Node): Automates recipes that pull GitHub, Slack, cloud, sheet and architecture data into boards and other outputs.
- **Metering Audit and Export** (Meteor on Node): Meters usage and allowances, records audit trails and compliance evidence, and exports and imports teams.
- **Platform Operations and Hosting** (Meteor on Node): Runs platform operations including instance details, migrations, self-host setup, Kubernetes and cloud providers.

## Drill into

- [AI agents and usage modules](../modules/ai-agents-and-usage.md): Controls AI agents, prompts, model bindings, agent reach, execution limits and MCP tools for agent services.
- [Learning and classrooms modules](../modules/learning-and-classrooms.md): Provides courses and classroom services, course library content, certificates, attestations and verifiable credentials.
- [Visual boards and diagrams modules](../modules/visual-boards-and-diagrams.md): Builds diagrams, architecture views, infographics, Mermaid exports, presentations and library decks and slates.
- [Enterprise Integrations modules](../modules/enterprise-integrations.md): Provides the enterprise server platform with shared enterprise code, Connect Hub and Slack integration.
- [Recipes and Automation modules](../modules/recipes-and-automation.md): Automates recipes that pull GitHub, Slack, cloud, sheet and architecture data into boards and other outputs.
