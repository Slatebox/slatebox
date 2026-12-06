<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Browser app

# Browser app: components

The part people use in their browser.

[Open the live slate](https://app.slatebox.com/canvas/8fb5c81406): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_7raef7lcg7iv["Main app service<br>[Meteor on Node]<br>10 components ›"]
    ga_rqmix2cuznig["ga_rqmix2cuznig"]
  end
  ga_dt4nsc42i5oy["Work tools"]
  subgraph ga_nimkdlxuwktn["Browser app [Meteor client]"]
    ga_45446wo7p36p[/"Shared client API<br>6 modules ›"/]
    ga_5t25kcoebx54["Recipes and installs"]
    ga_g2fbyw3bk2jg["Chat and collaboration"]
    ga_gqx4w7nbmomd["Presentations and Live Rooms"]
    ga_j4jky73w56hc["Library and Media"]
    ga_knjar5ml6aab["Enterprise and Integrations"]
    ga_pm2aeqk72b2q["Learning and courses<br>3 modules ›"]
    ga_qkcylk3l3ha5["Accounts Teams and Billing<br>4 modules ›"]
    ga_suk5je5xwyxn["Canvas and boards<br>12 modules ›"]
    ga_ys66gr26lsc5["Pages and Administration"]
  end
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other services"]
  ga_7raef7lcg7iv -->|"uses"| ga_45446wo7p36p
  ga_g2fbyw3bk2jg -->|"uses"| ga_45446wo7p36p
  ga_g2fbyw3bk2jg -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_j4jky73w56hc -->|"uses"| ga_45446wo7p36p
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_qkcylk3l3ha5 -->|"uses"| ga_45446wo7p36p
  ga_qkcylk3l3ha5 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_qkcylk3l3ha5 -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
  ga_suk5je5xwyxn -->|"uses"| ga_45446wo7p36p
  ga_suk5je5xwyxn -->|"uses"| ga_7raef7lcg7iv
  ga_suk5je5xwyxn -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_ys66gr26lsc5 <-->|"uses"| ga_45446wo7p36p
  ga_ys66gr26lsc5 -->|"uses"| ga_pm2aeqk72b2q
  ga_ys66gr26lsc5 -->|"uses"| ga_qkcylk3l3ha5
  ga_ys66gr26lsc5 -->|"uses"| ga_suk5je5xwyxn
```

## Parts

- **Shared client API** (Meteor client): Provides the browser entry point, routing, reusable layout and shared client and domain code used across the app.
- **Canvas and boards** (Meteor client): Contains the main board and slate components for editing, styling, nodes, workshops, projects and drawing tools.
- **Learning and courses** (Meteor client): Handles courses, checks, classroom posting and education entitlements for learners and teachers.
- **Accounts Teams and Billing** (Meteor client): Manages sign-in, profiles, teams, security, plans, credits and paying for subscriptions.
- **Chat and collaboration** (Meteor client): Supports AI conversation, chat cards and intents, and starting talks or interviews.
- **Library and Media** (Meteor client): Lets people browse, publish, review and export library boards, infographics, voice and walkthroughs.
- **Presentations and Live Rooms** (Meteor client): Runs presentations, live listening, huddles, presence and room sessions for people presenting together.
- **Pages and Administration** (Meteor client): Holds top-level pages plus admin, audit, feedback and AI controls for running the service.
- **Enterprise and Integrations** (Meteor client): Provides enterprise client features, integrations, compliance tools, saved places and self-hosting moves.
- **Recipes and installs** (Meteor client): Lets people discover, install and configure recipes that automate and extend their slates.

## Drill into

- [Shared client API modules](../modules/shared-client-api.md): Provides the browser entry point, routing, reusable layout and shared client and domain code used across the app.
- [Canvas and boards modules](../modules/canvas-and-boards.md): Contains the main board and slate components for editing, styling, nodes, workshops, projects and drawing tools.
- [Learning and courses modules](../modules/learning-and-courses.md): Handles courses, checks, classroom posting and education entitlements for learners and teachers.
- [Accounts Teams and Billing modules](../modules/accounts-teams-and-billing.md): Manages sign-in, profiles, teams, security, plans, credits and paying for subscriptions.
