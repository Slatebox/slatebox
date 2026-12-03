<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › App server

# App server: components

It serves the app, its methods and its API.

[Open the live slate](https://app.slatebox.com/canvas/376a4b7f2e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Live collaboration service"]
  subgraph ga_543y6tekcjko["App server [Meteor on Node]"]
    ga_5ae54xmkw7ye["Enterprise Platform and Integrations<br>12 modules ›"]
    ga_dfz526xkxquy["Live Voice and Metering"]
    ga_etlczwefh77u("Boards Library and Content<br>7 modules ›")
    ga_hwfpbortj3dw[/"Shared API Code<br>8 modules ›"/]
    ga_intxbbb2poqb["AI Agents and Control"]
    ga_oqp5c77knq3y["Recipes and Templates"]
    ga_rlcfioert2a4["Audit Security and Licensing<br>5 modules ›"]
    ga_sapxdgd2sdxk["Accounts and Identity"]
    ga_wdveqj5iejtf["Diagrams and Architecture<br>5 modules ›"]
    ga_wyv5vl6vh2pi[/"Core Server and Methods<br>12 modules ›"/]
  end
  ga_dt4nsc42i5oy["Work tools"]
  ga_eqresjlaffil["Model providers"]
  ga_grdjte5oa7ao["Request router<br>[caddy]"]
  ga_j3j2qfd6trlp["Stripe"]
  ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components ›"]
  ga_qkdv433onqxk["Video calls"]
  ga_rhv4wnbz5f5f["Browser app<br>[Meteor client]<br>9 components ›"]
  ga_sdgyot4mqbhf["Other outside services"]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_etlczwefh77u -->|"uses"| ga_hwfpbortj3dw
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_intxbbb2poqb -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_hwfpbortj3dw
  ga_sapxdgd2sdxk -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_sapxdgd2sdxk -->|"stores files and serves assets [HTTPS]"| ga_sdgyot4mqbhf
  ga_wyv5vl6vh2pi -->|"uses"| ga_dfz526xkxquy
  ga_wyv5vl6vh2pi -->|"uses"| ga_hwfpbortj3dw
  ga_wyv5vl6vh2pi -->|"uses"| ga_intxbbb2poqb
  ga_wyv5vl6vh2pi -->|"charges and meters [HTTPS]"| ga_j3j2qfd6trlp
  ga_wyv5vl6vh2pi -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wyv5vl6vh2pi -->|"uses"| ga_rlcfioert2a4
```

## Parts

- **Core Server and Methods** (Meteor on Node): Runs the main Meteor server, its actions, methods, and core app services.
- **Shared API Code** (Meteor on Node): Provides shared API models, security views, and vendor icons used across the app.
- **AI Agents and Control** (Meteor on Node): Controls AI providers, agents, prompts, execution, and agent access to boards.
- **Diagrams and Architecture** (Meteor on Node): Imports, exports, and analyses diagrams and architecture for boards and presentations.
- **Accounts and Identity** (Meteor on Node): Handles sign-in, SSO, OAuth, provisioning, profiles, and team identity.
- **Boards Library and Content** (Meteor on Node): Manages projects, board libraries, shapes, onboarding, voting, feedback, and walkthroughs.
- **Live Voice and Metering** (Meteor on Node): Supports live collaboration, voice, transcription, and usage metering.
- **Recipes and Templates** (Meteor on Node): Defines reusable board recipes that render content from external tools and data.
- **Enterprise Platform and Integrations** (Meteor on Node): Provides enterprise server features and connects external tools like Slack, GitHub, Google, and Linear.
- **Audit Security and Licensing** (Meteor on Node): Records audit trails, attestations, exports, link protection, and software licensing.

## Drill into

- [Core Server and Methods modules](../modules/core-server-and-methods.md): Runs the main Meteor server, its actions, methods, and core app services.
- [Shared API Code modules](../modules/shared-api-code.md): Provides shared API models, security views, and vendor icons used across the app.
- [Diagrams and Architecture modules](../modules/diagrams-and-architecture.md): Imports, exports, and analyses diagrams and architecture for boards and presentations.
- [Boards Library and Content modules](../modules/boards-library-and-content.md): Manages projects, board libraries, shapes, onboarding, voting, feedback, and walkthroughs.
- [Enterprise Platform and Integrations modules](../modules/enterprise-platform-and-integrations.md): Provides enterprise server features and connects external tools like Slack, GitHub, Google, and Linear.
- [Audit Security and Licensing modules](../modules/audit-security-and-licensing.md): Records audit trails, attestations, exports, link protection, and software licensing.
