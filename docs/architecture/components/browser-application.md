<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Browser Application

# Browser Application: components

It is what people use in the browser.

[Open the live slate](https://app.slatebox.com/canvas/c4a1159282): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["Application Server<br>[Meteor on Node]<br>11 components ›"]
  ga_dt4nsc42i5oy["Work Tools"]
  ga_j3j2qfd6trlp["Stripe"]
  subgraph ga_nimkdlxuwktn["Browser Application [Meteor client]"]
    ga_2phce4lcsqt6[/"Shared API and Client<br>7 modules ›"/]
    ga_34t4iuny4cop["Billing and Plans<br>4 modules ›"]
    ga_5snj3gk4rruq["Recipes and Library"]
    ga_7zeojlqri3m5["AI Agents and Integrations"]
    ga_n2gnetnukxdz["App Shell and Pages"]
    ga_nyj6sa2dcnal["Accounts and Teams<br>4 modules ›"]
    ga_suk5je5xwyxn["Canvas and Boards<br>12 modules ›"]
    ga_va25nzmsh5po["Admin and Control"]
    ga_w4pvbm7zjlas["Brand and Infographics"]
    ga_wtpkhx4aa547["Collaboration and Live"]
  end
  ga_qkdv433onqxk["Video Call Services"]
  ga_sdgyot4mqbhf["Other Outside Services"]
  ga_34t4iuny4cop -->|"charges and meters [HTTPS]"| ga_j3j2qfd6trlp
  ga_7raef7lcg7iv -->|"uses"| ga_2phce4lcsqt6
  ga_7zeojlqri3m5 -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_7zeojlqri3m5 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
  ga_7zeojlqri3m5 -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_n2gnetnukxdz -->|"uses"| ga_2phce4lcsqt6
  ga_n2gnetnukxdz <-->|"uses"| ga_suk5je5xwyxn
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_nyj6sa2dcnal -->|"uses"| ga_2phce4lcsqt6
  ga_suk5je5xwyxn -->|"uses"| ga_2phce4lcsqt6
  ga_suk5je5xwyxn -->|"uses"| ga_7raef7lcg7iv
  ga_suk5je5xwyxn -->|"uses"| ga_wtpkhx4aa547
  ga_va25nzmsh5po -->|"uses"| ga_2phce4lcsqt6
  ga_va25nzmsh5po -->|"uses"| ga_n2gnetnukxdz
  ga_wtpkhx4aa547 -->|"uses"| ga_2phce4lcsqt6
```

## Parts

- **App Shell and Pages** (Meteor client): Browser entry points, routing, shared layout and the main page screens users move between.
- **Shared API and Client** (Meteor client): Common data models and client-side API helpers shared by accounts, boards, billing and integrations.
- **Accounts and Teams** (Meteor client): Profile settings, organizations and teams, and sign-in through passkeys, SSO, social accounts and phone pairing.
- **Billing and Plans** (Meteor client): Credits and balances, checkout and payment panes, and pro and business pricing and plan catalogues.
- **Admin and Control** (Meteor client): Site administration, activity audit, AI controls and agent allowances, and product update notices.
- **Canvas and Boards** (Meteor client): Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.
- **Collaboration and Live** (Meteor client): Presentations, live listening and voice sessions, real-time presence and huddles, walkthroughs, starting live talks and feedback.
- **AI Agents and Integrations** (Meteor client): AI panels, enterprise agent policies, third-party integrations, imported places and self-hosted move-to-cloud tools.
- **Recipes and Library** (Meteor client): Recipe catalog and install wizards plus the library of boards and templates to browse, publish and add to a slate.
- **Brand and Infographics** (Meteor client): Workspace brand kits and generated infographics with selectable looks, variants and export cards.

## Drill into

- [Shared API and Client modules](../modules/shared-api-and-client.md): Common data models and client-side API helpers shared by accounts, boards, billing and integrations.
- [Accounts and Teams modules](../modules/accounts-and-teams.md): Profile settings, organizations and teams, and sign-in through passkeys, SSO, social accounts and phone pairing.
- [Billing and Plans modules](../modules/billing-and-plans.md): Credits and balances, checkout and payment panes, and pro and business pricing and plan catalogues.
- [Canvas and Boards modules](../modules/canvas-and-boards.md): Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.
