<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Billing and team management modules

# Billing and team management: modules

Maintains payment checkouts, pricing tiers, organization invitations, and team-specific configuration panels.

[Open the live slate](https://app.slatebox.com/canvas/e1a59af08b): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_d7qvupqkk36a["Billing and team management"]
    ga_fadeibw5ybfa["Billing interface<br>Balances, charges, credits, and team panels"]
    ga_hp62acemjl54("Business catalog<br>Business plan catalog")
    ga_qkwppkqgfwng["Billing<br>Payment checkout next-step handling"]
    ga_yu3vyi5wamvn["Pro pricing<br>Pricing tiers for Pro"]
  end
  ga_fadeibw5ybfa -->|"uses"| ga_hp62acemjl54
  ga_fadeibw5ybfa -->|"uses"| ga_qkwppkqgfwng
  ga_fadeibw5ybfa -->|"uses"| ga_yu3vyi5wamvn
```

As of Slatebox/slatebox @ 76940f9.

Billing and team management: Maintains payment checkouts, pricing tiers, organization invitations, and team-specific configuration panels. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, Speedometer by Rizalwale.
