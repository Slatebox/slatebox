<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Web application](../components/web-application.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Web application](../components/web-application.md) › Billing and accounts modules

# Billing and accounts: modules

Manages billing balances, pricing structures, payment flows, and user profiles.

[Open the live slate](https://app.slatebox.com/canvas/5b3224e73b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_lfr2nfai53tq["Billing and accounts"]
    ga_bwamc4tgvbk3("Pro")
    ga_dn764igw45qb["Billing"]
    ga_ecl4rvhouur2["Interface<br>calls Google Workspace, Stripe"]
  end
  ga_ecl4rvhouur2 -->|"uses"| ga_bwamc4tgvbk3
  ga_ecl4rvhouur2 -->|"uses"| ga_dn764igw45qb
```

As of Slatebox/slatebox @ 83d6113.

Billing and accounts: Manages billing balances, pricing structures, payment flows, and user profiles. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, Speedometer by Rizalwale.
