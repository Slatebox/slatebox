<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › Application server

# Application server: components

Serves the main application, handles its backend methods, and provides its API.

[Open the live slate](https://app.slatebox.com/canvas/99be7c66e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Real time sync manager"]
  subgraph ga_543y6tekcjko["Application server [Meteor on Node]"]
    ga_2jvwq6zbccun("Developer tools")
    ga_55ldjxd4yrpa["Recipes and automation<br>3 modules"]
    ga_doptn6jgnwlm[/"Shared core API<br>12 modules"/]
    ga_dvfz36r5tju4["Infographics and diagrams<br>5 modules"]
    ga_l5uqkgknuqwk["Enterprise integrations<br>12 modules"]
    ga_nh7uxjbfl46g("Learning and classrooms<br>5 modules")
    ga_rik5ekru4xyu("Collaboration and projects<br>6 modules")
    ga_ui6322idj6vm["Agents and usage<br>4 modules"]
    ga_v4crq7cukhpk("Operations and metrics")
    ga_wyv5vl6vh2pi[/"Core server and methods<br>12 modules"/]
    ga_yd4td62rktag["Authentication and identity"]
  end
  ga_b7zmjkul2w3n["Cloud infrastructure providers"]
  ga_dt4nsc42i5oy["Productivity software"]
  ga_eqresjlaffil["Artificial intelligence models"]
  ga_fqdnwzaceawh[/"Agent connection server<br>[slatebox-mcp]"/]
  ga_grdjte5oa7ao["Request router<br>[caddy]"]
  ga_kl7cqwgxwwzy["Workflow connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
  ga_qkdv433onqxk["Video calling systems"]
  ga_rhv4wnbz5f5f["User interface<br>[Meteor client]<br>9 components"]
  ga_sdgyot4mqbhf["Other third party services"]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_fqdnwzaceawh -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_doptn6jgnwlm
  ga_rik5ekru4xyu -->|"uses"| ga_doptn6jgnwlm
  ga_ui6322idj6vm -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_ui6322idj6vm -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_wyv5vl6vh2pi -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_wyv5vl6vh2pi -->|"uses"| ga_doptn6jgnwlm
  ga_wyv5vl6vh2pi -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wyv5vl6vh2pi -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
  ga_wyv5vl6vh2pi -->|"uses"| ga_ui6322idj6vm
  ga_wyv5vl6vh2pi -->|"uses"| ga_v4crq7cukhpk

  ga_2jvwq6zbccun ~~~ ga_55ldjxd4yrpa ~~~ ga_dvfz36r5tju4 ~~~ ga_l5uqkgknuqwk
  ga_nh7uxjbfl46g ~~~ ga_yd4td62rktag
```

As of Slatebox/slatebox @ df0c936.

Application server: Serves the main application, handles its backend methods, and provides its API. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links; also used: Database store.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

Caddy icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Enterprise integrations** (Meteor on Node): Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations.
- **Recipes and automation** (Meteor on Node): Workflows and webhooks to synchronize external platforms like GitHub and Slack directly with workspaces.
- **Agents and usage** (Meteor on Node): Orchestrates model providers, prompt bindings, custom agents, and assistant-driven board automation.
- **Learning and classrooms** (Meteor on Node): LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges.
- **Infographics and diagrams** (Meteor on Node): Imports and compiles visual assets from sources like Mermaid, Excalidraw, and PowerPoint.
- **Shared core API** (Meteor on Node): Common data structures for element styling, visual templates, canvas slates, and presentation view layers.
- **Core server and methods** (Meteor on Node): Meteor server boot routines, core business logic methods, and primary server actions.
- **Authentication and identity** (Meteor on Node): Manages user credential verification, single sign-on federation, SCIM provisioning, and secure route gateways.
- **Collaboration and projects** (Meteor on Node): Manages user projects, collaborative rooms, voice communication relays, and workspace export packages.
- **Operations and metrics** (Meteor on Node): Handles telemetry dashboards, user action auditing, runtime usage limits, local installation updates, and database migrations.
- **Developer tools** (Meteor on Node): Manages runtime execution, developer APIs, Model Context Protocol configurations, and secure cloud pairings.

## Drill into

- [Enterprise integrations modules](../modules/enterprise-integrations.md): Core server capabilities, compliance evidence connectors, live data synchronization, and enterprise integrations.
- [Recipes and automation modules](../modules/recipes-and-automation.md): Workflows and webhooks to synchronize external platforms like GitHub and Slack directly with workspaces.
- [Agents and usage modules](../modules/agents-and-usage.md): Orchestrates model providers, prompt bindings, custom agents, and assistant-driven board automation.
- [Learning and classrooms modules](../modules/learning-and-classrooms.md): LMS features including educational classrooms, course curriculums, assignment trackers, and certification badges.
- [Infographics and diagrams modules](../modules/infographics-and-diagrams.md): Imports and compiles visual assets from sources like Mermaid, Excalidraw, and PowerPoint.
- [Shared core API modules](../modules/shared-core-api.md): Common data structures for element styling, visual templates, canvas slates, and presentation view layers.
- [Core server and methods modules](../modules/core-server-and-methods.md): Meteor server boot routines, core business logic methods, and primary server actions.
- [Authentication and identity modules](../modules/authentication-and-identity.md): Manages user credential verification, single sign-on federation, SCIM provisioning, and secure route gateways.
- [Collaboration and projects modules](../modules/collaboration-and-projects.md): Manages user projects, collaborative rooms, voice communication relays, and workspace export packages.
