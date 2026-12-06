<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Browser app

# Browser app: components

What people use in the browser.

[Open the live slate](https://app.slatebox.com/canvas/8fb5c81406): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Main application server<br>[Meteor on Node]<br>10 components"]
  ga_dt4nsc42i5oy["Work tools"]
  subgraph ga_nimkdlxuwktn["Browser app [Meteor client]"]
    ga_45446wo7p36p[/"Shared client API<br>4 modules"/]
    ga_5t25kcoebx54["Recipes and installs"]
    ga_g2fbyw3bk2jg["Chat and collaboration"]
    ga_klrfylazh7fe["Library and Projects"]
    ga_knjar5ml6aab["Enterprise and Integrations<br>5 modules"]
    ga_n2gnetnukxdz["App Shell and Pages"]
    ga_pm2aeqk72b2q["Learning and courses<br>3 modules"]
    ga_pvnss36n7vpk["Accounts and Sign-in"]
    ga_qkcylk3l3ha5["Accounts Teams and Billing<br>4 modules"]
    ga_qxqs4inl4cb3["AI and Agents"]
    ga_tvurdsofoaw2["Administration and Audit"]
    ga_ya3zelho4ilu["Boards and Canvas"]
  end
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other services"]
  ga_klrfylazh7fe -->|"uses"| ga_45446wo7p36p
  ga_n2gnetnukxdz <-->|"uses"| ga_45446wo7p36p
  ga_n2gnetnukxdz -->|"uses"| ga_klrfylazh7fe
  ga_n2gnetnukxdz -->|"uses"| ga_pm2aeqk72b2q
  ga_n2gnetnukxdz -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_qkcylk3l3ha5 -->|"uses"| ga_45446wo7p36p
  ga_qkcylk3l3ha5 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_qkcylk3l3ha5 -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
  ga_qxqs4inl4cb3 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_tvurdsofoaw2 -->|"uses"| ga_n2gnetnukxdz
  ga_ya3zelho4ilu -->|"uses"| ga_45446wo7p36p
  ga_ya3zelho4ilu -->|"uses"| ga_n2gnetnukxdz
```

As of Slatebox/slatebox @ 655f45b.

Browser app: What people use in the browser. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Gear by Max Hancock, Lightning Bolt by Robin Locksley, Server by YOSHA, Speedometer by Rizalwale, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

## Parts

- **Boards and Canvas** (Meteor client): Editing tools and presentation views for drawing, styling and arranging nodes on boards.
- **Learning and courses** (Meteor client): Course catalogues, course pages, builders and classroom tools for making and taking courses.
- **Chat and collaboration** (Meteor client): Chat cards, presence, rooms, voting and other features for people working together in real time.
- **AI and Agents** (Meteor client): AI settings, agent starters and voice controls for starting and talking with AI agents.
- **Accounts Teams and Billing** (Meteor client): Plans, payments, pricing and team and organisation management for businesses.
- **Accounts and Sign-in** (Meteor client): Profiles, passkeys, social and school sign-in, phones and security settings for accounts.
- **Library and Projects** (Meteor client): A browsable library and project tools for saving, reviewing, importing and organising boards.
- **Enterprise and Integrations** (Meteor client): Enterprise-only client screens, live listening, saved places and third-party integrations.
- **Recipes and installs** (Meteor client): Ready-made recipes and the wizard for installing and configuring them on a slate.
- **Administration and Audit** (Meteor client): Admin pages for AI control, updates and audit logs to manage the whole service.
- **App Shell and Pages** (Meteor client): Top-level routing, pages, shared layout and app state that hold the browser experience together.
- **Shared client API** (Meteor client): Common API definitions, client calls and reusable components shared across the app.

## Drill into

- [Learning and courses modules](../modules/learning-and-courses.md): Course catalogues, course pages, builders and classroom tools for making and taking courses.
- [Accounts Teams and Billing modules](../modules/accounts-teams-and-billing.md): Plans, payments, pricing and team and organisation management for businesses.
- [Enterprise and Integrations modules](../modules/enterprise-and-integrations.md): Enterprise-only client screens, live listening, saved places and third-party integrations.
- [Shared client API modules](../modules/shared-client-api.md): Common API definitions, client calls and reusable components shared across the app.
