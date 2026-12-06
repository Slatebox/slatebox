<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Accounts Teams and Billing modules

# Accounts Teams and Billing: modules

Manages sign-in, profiles, teams, security, plans, credits and paying for subscriptions.

[Open the live slate](https://app.slatebox.com/canvas/3aed06aa7e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_j6vrx4aylibd["Accounts Teams and Billing"]
    ga_e33dnapcjmsb["Pro Plan Pricing<br>Pricing for pro plans"]
    ga_i5ea4bwttuwp["Billing<br>Handles billing payment next step"]
    ga_mwyvs3ke3ojc("Business Plan Catalog<br>Catalog of business plan options")
    ga_ylryhczjgpyb["Account Billing Interface<br>Displays balances charges credits panels"]
  end
  ga_ylryhczjgpyb -->|"uses"| ga_e33dnapcjmsb
  ga_ylryhczjgpyb -->|"uses"| ga_i5ea4bwttuwp
  ga_ylryhczjgpyb -->|"uses"| ga_mwyvs3ke3ojc
```
