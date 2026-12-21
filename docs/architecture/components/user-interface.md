<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › User interface

# User interface: components

The application that people interact with inside their web browser.

[Open the live slate](https://app.slatebox.com/canvas/8fb5c81406): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Application server<br>[Meteor on Node]<br>11 components"]
  ga_dt4nsc42i5oy["Productivity software"]
  subgraph ga_nimkdlxuwktn["User interface [Meteor client]"]
    ga_45446wo7p36p[/"Shared client API<br>7 modules"/]
    ga_5t25kcoebx54["Recipes and installs"]
    ga_abn4k2e4ful4["Core canvas components<br>4 modules"]
    ga_knjar5ml6aab["Enterprise and integrations"]
    ga_mns4kf2ec4yc["Profiles and authentication"]
    ga_pm2aeqk72b2q["Learning and courses<br>3 modules"]
    ga_q7hgdx5jv3lm["Library and presentation media<br>3 modules"]
    ga_tvurdsofoaw2["Administration and audit"]
    ga_v5sk65ifohtw["Billing and team management<br>4 modules"]
  end
  ga_qkdv433onqxk["Video calling systems"]
  ga_sdgyot4mqbhf["Other third party services"]
  ga_7raef7lcg7iv -->|"uses"| ga_45446wo7p36p
  ga_abn4k2e4ful4 -->|"uses"| ga_45446wo7p36p
  ga_abn4k2e4ful4 -->|"uses"| ga_7raef7lcg7iv
  ga_abn4k2e4ful4 -->|"uses"| ga_pm2aeqk72b2q
  ga_abn4k2e4ful4 -->|"uses"| ga_q7hgdx5jv3lm
  ga_abn4k2e4ful4 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_abn4k2e4ful4 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_abn4k2e4ful4 -->|"uses"| ga_v5sk65ifohtw
  ga_mns4kf2ec4yc -->|"uses"| ga_45446wo7p36p
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_q7hgdx5jv3lm -->|"uses"| ga_45446wo7p36p
  ga_tvurdsofoaw2 -->|"uses"| ga_45446wo7p36p
  ga_v5sk65ifohtw -->|"uses"| ga_45446wo7p36p
  ga_v5sk65ifohtw -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_v5sk65ifohtw -->|"charges and meters [HTTPS]"| ga_sdgyot4mqbhf
```

As of Slatebox/slatebox @ 4b8df87.

User interface: The application that people interact with inside their web browser. A part with modules opens them; the others link to their folder on GitHub.

Not drawn: more links between these parts; single-import links.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Gear by Max Hancock, Server by YOSHA, Speedometer by Rizalwale, bucket by OCHA Visual, code by BlockSurvey, padlock by HideMaru, website by Selot Lo.

## Parts

- **Shared client API** (Meteor client): Manages core application routing, state stores, fundamental client APIs, and main layouts.
- **Profiles and authentication** (Meteor client): Handles user profiles, sign-in providers, passkeys, SSO integration, and core security policies.
- **Core canvas components** (Meteor client): Powers the interactive whiteboard canvas, diagramming tools, node interactions, and presenter voice controls.
- **Enterprise and integrations** (Meteor client): Coordinates multi-user collaboration huddles, shared places, team branding, and enterprise-grade cloud environments.
- **Billing and team management** (Meteor client): Maintains payment checkouts, pricing tiers, organization invitations, and team-specific configuration panels.
- **Recipes and installs** (Meteor client): Orchestrates workflow automation recipes, agent content creators, and recipe installation wizards.
- **Learning and courses** (Meteor client): Supports classroom activities, course curation, lesson plan builders, and academic integrations.
- **Administration and audit** (Meteor client): Provides management consoles for system updates, agent usage monitoring, audit logging, and developer tools.
- **Library and presentation media** (Meteor client): Manages templates, media packages, slide decks, infographics, and content imports or exports.

## Drill into

- [Shared client API modules](../modules/shared-client-api.md): Manages core application routing, state stores, fundamental client APIs, and main layouts.
- [Core canvas components modules](../modules/core-canvas-components.md): Powers the interactive whiteboard canvas, diagramming tools, node interactions, and presenter voice controls.
- [Enterprise and integrations modules](../modules/enterprise-and-integrations.md): Coordinates multi-user collaboration huddles, shared places, team branding, and enterprise-grade cloud environments.
- [Billing and team management modules](../modules/billing-and-team-management.md): Maintains payment checkouts, pricing tiers, organization invitations, and team-specific configuration panels.
- [Learning and courses modules](../modules/learning-and-courses.md): Supports classroom activities, course curation, lesson plan builders, and academic integrations.
- [Administration and audit modules](../modules/administration-and-audit.md): Provides management consoles for system updates, agent usage monitoring, audit logging, and developer tools.
- [Library and presentation media modules](../modules/library-and-presentation-media.md): Manages templates, media packages, slide decks, infographics, and content imports or exports.
