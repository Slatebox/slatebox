<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Containers](../containers.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › Browser app

# Browser app: components

It is what people use in the browser.

[Open the live slate](https://app.slatebox.com/canvas/c4a1159282): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  ga_7raef7lcg7iv["App server<br>[Meteor on Node]<br>10 components ›"]
  ga_dt4nsc42i5oy["Work tools"]
  ga_j3j2qfd6trlp["Stripe"]
  subgraph ga_nimkdlxuwktn["Browser app [Meteor client]"]
    ga_2phce4lcsqt6[/"Shared API and Client<br>4 modules ›"/]
    ga_34t4iuny4cop["Billing and Plans<br>4 modules ›"]
    ga_5dwn6bsryfd4["Enterprise and Admin"]
    ga_5snj3gk4rruq["Recipes and Library"]
    ga_mvnidxlryrw3["Components and AI Agents"]
    ga_n2gnetnukxdz["App Shell and Pages"]
    ga_nex727uwxzvl["Canvas and Editing<br>9 modules ›"]
    ga_nyj6sa2dcnal["Accounts and Teams<br>4 modules ›"]
    ga_wtpkhx4aa547["Collaboration and Live"]
  end
  ga_qkdv433onqxk["Video calls"]
  ga_sdgyot4mqbhf["Other outside services"]
  ga_34t4iuny4cop -->|"syncs work items [HTTPS]"| ga_dt4nsc42i5oy
  ga_34t4iuny4cop -->|"charges and meters [HTTPS]"| ga_j3j2qfd6trlp
  ga_5dwn6bsryfd4 -->|"uses"| ga_2phce4lcsqt6
  ga_5dwn6bsryfd4 -->|"uses"| ga_n2gnetnukxdz
  ga_7raef7lcg7iv -->|"uses"| ga_2phce4lcsqt6
  ga_mvnidxlryrw3 -->|"uses"| ga_2phce4lcsqt6
  ga_n2gnetnukxdz -->|"uses"| ga_2phce4lcsqt6
  ga_n2gnetnukxdz -->|"uses"| ga_7raef7lcg7iv
  ga_n2gnetnukxdz <-->|"uses"| ga_mvnidxlryrw3
  ga_n2gnetnukxdz <-->|"uses"| ga_nex727uwxzvl
  ga_n2gnetnukxdz -->|"reads code [HTTPS]"| ga_sdgyot4mqbhf
  ga_nex727uwxzvl -->|"uses"| ga_2phce4lcsqt6
  ga_nimkdlxuwktn -->|"calls methods and subscribes [DDP]"| ga_7raef7lcg7iv
  ga_wtpkhx4aa547 -->|"hosts calls [HTTPS]"| ga_qkdv433onqxk
```

## Parts

- **App Shell and Pages** (Meteor client): Provides the browser app entry points, routing, shared layout and the main pages a user opens.
- **Accounts and Teams** (Meteor client): Handles sign-in, profiles, phones and passkeys, plus creating and securing teams and organizations.
- **Billing and Plans** (Meteor client): Shows balances, credits and charges and guides users through paying, managing plans and business billing.
- **Components and AI Agents** (Meteor client): Contains the general UI component library plus AI assistants, agent presence and tasks, and voice interaction.
- **Canvas and Editing** (Meteor client): Supplies the slate canvas and its editing tools, including nodes, shapes, style controls, projects and workshop features.
- **Collaboration and Live** (Meteor client): Supports live collaboration through presentations, huddles, walkthroughs, feedback and enterprise live sessions.
- **Recipes and Library** (Meteor client): Lets users browse, install and review recipes and library templates and add them to their slates.
- **Enterprise and Admin** (Meteor client): Covers enterprise integrations, branding and self-hosting, plus admin controls, AI administration, updates and audit tools.
- **Shared API and Client** (Meteor client): Contains shared client-side API helpers, common data definitions and security and vendor-icon utilities used across the app.

## Drill into

- [Accounts and Teams modules](../modules/accounts-and-teams.md): Handles sign-in, profiles, phones and passkeys, plus creating and securing teams and organizations.
- [Billing and Plans modules](../modules/billing-and-plans.md): Shows balances, credits and charges and guides users through paying, managing plans and business billing.
- [Canvas and Editing modules](../modules/canvas-and-editing.md): Supplies the slate canvas and its editing tools, including nodes, shapes, style controls, projects and workshop features.
- [Shared API and Client modules](../modules/shared-api-and-client.md): Contains shared client-side API helpers, common data definitions and security and vendor-icon utilities used across the app.
