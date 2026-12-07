<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › Web application

# Web application: components

This is the user interface that runs inside the customer's web browser.

[Open the live slate](https://app.slatebox.com/canvas/8fb5c81406): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Application server<br>[Meteor on Node]<br>10 components"]
  ga_dt4nsc42i5oy["Workplace tools"]
  subgraph ga_nimkdlxuwktn["Web application [Meteor client]"]
    ga_45446wo7p36p[/"Shared client API<br>3 modules"/]
    ga_5t25kcoebx54["Recipes and installs"]
    ga_abn4k2e4ful4["Core canvas components<br>12 modules"]
    ga_d3o6uuardomm["Teams and security"]
    ga_e3wu5zwkgsfc["Billing and accounts<br>3 modules"]
    ga_g2fbyw3bk2jg["Chat and collaboration"]
    ga_hyyl2wgoh5bk["Live huddle and voice"]
    ga_knjar5ml6aab["Enterprise and integrations"]
    ga_n2gnetnukxdz["App shell and pages"]
    ga_pm2aeqk72b2q["Learning and courses<br>3 modules"]
    ga_tvurdsofoaw2["Administration and audit<br>6 modules"]
    ga_z7z52kinvn24["Library and templates"]
  end
  ga_qkdv433onqxk["Video call services"]
  ga_sdgyot4mqbhf["External services"]
  ga_7raef7lcg7iv -->|"uses"| ga_45446wo7p36p
  ga_abn4k2e4ful4 -->|"uses"| ga_45446wo7p36p
  ga_abn4k2e4ful4 -->|"uses"| ga_7raef7lcg7iv
  ga_e3wu5zwkgsfc -->|"uses"| ga_45446wo7p36p
  ga_e3wu5zwkgsfc -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_e3wu5zwkgsfc -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
  ga_g2fbyw3bk2jg -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_n2gnetnukxdz -->|"uses"| ga_45446wo7p36p
  ga_n2gnetnukxdz <-->|"uses"| ga_abn4k2e4ful4
  ga_n2gnetnukxdz -->|"uses"| ga_pm2aeqk72b2q
  ga_n2gnetnukxdz -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_n2gnetnukxdz -->|"uses"| ga_z7z52kinvn24
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_tvurdsofoaw2 -->|"uses"| ga_n2gnetnukxdz
  ga_z7z52kinvn24 -->|"uses"| ga_45446wo7p36p
```

As of Slatebox/slatebox @ 83d6113.

Web application: This is the user interface that runs inside the customer's web browser. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Gear by Max Hancock, Lightning Bolt by Robin Locksley, Server by YOSHA, Speedometer by Rizalwale, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

## Parts

- **App shell and pages** (Meteor client): Manages core page routing, common page layouts, user onboarding steps, and visual delight features.
- **Shared client API** (Meteor client): Provides generic shared APIs, client-side actions, and global state management atoms.
- **Core canvas components** (Meteor client): Powers the interactive canvas elements, presentations, styling bars, board workshops, and drawing shapes.
- **Learning and courses** (Meteor client): Coordinates classroom integrations, courses catalog, lessons builder, and educational tools.
- **Billing and accounts** (Meteor client): Manages billing balances, pricing structures, payment flows, and user profiles.
- **Teams and security** (Meteor client): Handles organizational management, secure domains, single sign-on access, and enterprise server connections.
- **Enterprise and integrations** (Meteor client): Links standard and third-party integrations, compliance tools, vendor logos, and external authentication methods.
- **Live huddle and voice** (Meteor client): Enables multi-user voice communication, active call rooms, presence status, and real-time collaboration prompts.
- **Recipes and installs** (Meteor client): Depatches connection plan recipes, installation wizards, and client workflow automation.
- **Chat and collaboration** (Meteor client): Processes chat intents, interaction cards, and smart assistant configurations.
- **Library and templates** (Meteor client): Maintains shared assets, projects libraries, infographic exports, brand configurations, and walkthrough guides.
- **Administration and audit** (Meteor client): Controls administrative consoles, agent limits, course building limits, and platform patches.

## Drill into

- [Shared client API modules](../modules/shared-client-api.md): Provides generic shared APIs, client-side actions, and global state management atoms.
- [Core canvas components modules](../modules/core-canvas-components.md): Powers the interactive canvas elements, presentations, styling bars, board workshops, and drawing shapes.
- [Learning and courses modules](../modules/learning-and-courses.md): Coordinates classroom integrations, courses catalog, lessons builder, and educational tools.
- [Billing and accounts modules](../modules/billing-and-accounts.md): Manages billing balances, pricing structures, payment flows, and user profiles.
- [Enterprise and integrations modules](../modules/enterprise-and-integrations.md): Links standard and third-party integrations, compliance tools, vendor logos, and external authentication methods.
- [Administration and audit modules](../modules/administration-and-audit.md): Controls administrative consoles, agent limits, course building limits, and platform patches.
