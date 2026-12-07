<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Application server

# Application server: components

This component runs the core application logic and serves its actions and API.

[Open the live slate](https://app.slatebox.com/canvas/99be7c66e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_2bvxn4gkzayh["Collaboration sync"]
  subgraph ga_543y6tekcjko["Application server [Meteor on Node]"]
    ga_55ldjxd4yrpa["Recipes and automation<br>3 modules"]
    ga_doptn6jgnwlm[/"Shared core API<br>12 modules"/]
    ga_hwh2cp6hlak2["Infographics and visuals<br>6 modules"]
    ga_kedqj4yp5q4b["Metering and audit"]
    ga_l5uqkgknuqwk["Enterprise integrations<br>12 modules"]
    ga_llvtlcn75q52("Live rooms and voice")
    ga_nh7uxjbfl46g("Learning and classrooms")
    ga_ui6322idj6vm["Agents and usage<br>5 modules"]
    ga_wyv5vl6vh2pi[/"Core server and methods<br>12 modules"/]
    ga_yd4td62rktag["Authentication and identity<br>10 modules"]
  end
  ga_b7zmjkul2w3n["Cloud infrastructure services"]
  ga_dt4nsc42i5oy["Workplace tools"]
  ga_eqresjlaffil["Agent model providers"]
  ga_fqdnwzaceawh[/"Integration server<br>[slatebox-mcp]"/]
  ga_grdjte5oa7ao["Network proxy<br>[caddy]"]
  ga_kl7cqwgxwwzy["Automation connectors<br>[n8n-nodes-slatebox, zapier-slatebox]<br>5 components"]
  ga_qkdv433onqxk["Video call services"]
  ga_rhv4wnbz5f5f["Web application<br>[Meteor client]<br>12 components"]
  ga_sdgyot4mqbhf["External services"]
  ga_543y6tekcjko -->|"routes requests to [HTTPS]"| ga_2bvxn4gkzayh
  ga_fqdnwzaceawh -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_grdjte5oa7ao -->|"routes requests to [HTTPS]"| ga_543y6tekcjko
  ga_kl7cqwgxwwzy -->|"calls the API [HTTPS]"| ga_543y6tekcjko
  ga_l5uqkgknuqwk -->|"stores files and serves assets [HTTPS]"| ga_b7zmjkul2w3n
  ga_rhv4wnbz5f5f -->|"calls methods and subscribes [DDP]"| ga_543y6tekcjko
  ga_rhv4wnbz5f5f -->|"uses"| ga_doptn6jgnwlm
  ga_ui6322idj6vm -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_ui6322idj6vm -->|"runs agent features [HTTPS]"| ga_eqresjlaffil
  ga_ui6322idj6vm -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_wyv5vl6vh2pi -->|"uses"| ga_doptn6jgnwlm
  ga_wyv5vl6vh2pi -->|"uses"| ga_hwh2cp6hlak2
  ga_wyv5vl6vh2pi -->|"uses"| ga_kedqj4yp5q4b
  ga_wyv5vl6vh2pi -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_wyv5vl6vh2pi -->|"uses"| ga_ui6322idj6vm
```

As of Slatebox/slatebox @ fa5ca14.

Application server: This component runs the core application logic and serves its actions and API. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links; also used: Database.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, Package by zahrotul fuadah, Server by YOSHA, Speedometer by Rizalwale, broadcast by Consumer Financial Protection Bureau, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

Caddy icons from Simple Icons (CC0 1.0); each is its owner's trademark.

## Parts

- **Shared core API** (Meteor on Node): Provides key shared API structures, including document architectures, diagram specifications, and shared room utilities.
- **Core server and methods** (Meteor on Node): Powers the primary server execution model, backend migrations, registration actions, and project lifecycles.
- **Agents and usage** (Meteor on Node): Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls.
- **Infographics and visuals** (Meteor on Node): Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls.
- **Enterprise integrations** (Meteor on Node): Implements secure high-availability integrations, custom connection hubs, provider connectors, and Kubernetes services.
- **Live rooms and voice** (Meteor on Node): Coordinates active workspace synchronization, meeting routes, live video tools, and speech-to-text transfers.
- **Recipes and automation** (Meteor on Node): Automates cloud resource synchronization, GitHub connections, custom triggers, and ledger actions.
- **Authentication and identity** (Meteor on Node): Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles.
- **Learning and classrooms** (Meteor on Node): Supervises course journey builders, classroom student rosters, assignment scoring, and education portals.
- **Metering and audit** (Meteor on Node): Audits key system event chains, keeps records of user activities, meters resource limits, and runs exports.

## Drill into

- [Shared core API modules](../modules/shared-core-api.md): Provides key shared API structures, including document architectures, diagram specifications, and shared room utilities.
- [Core server and methods modules](../modules/core-server-and-methods.md): Powers the primary server execution model, backend migrations, registration actions, and project lifecycles.
- [Agents and usage modules](../modules/agents-and-usage.md): Sustains prompt management, intelligent workflows, direct agent interface methods, and core agent controls.
- [Infographics and visuals modules](../modules/infographics-and-visuals.md): Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls.
- [Enterprise integrations modules](../modules/enterprise-integrations.md): Implements secure high-availability integrations, custom connection hubs, provider connectors, and Kubernetes services.
- [Recipes and automation modules](../modules/recipes-and-automation.md): Automates cloud resource synchronization, GitHub connections, custom triggers, and ledger actions.
- [Authentication and identity modules](../modules/authentication-and-identity.md): Manages user authentication methods, single sign-on flows, social network log-ins, security credentials, and profiles.
- [Learning and classrooms modules](../modules/learning-and-classrooms.md): Supervises course journey builders, classroom student rosters, assignment scoring, and education portals.
- [Metering and audit modules](../modules/metering-and-audit.md): Audits key system event chains, keeps records of user activities, meters resource limits, and runs exports.
