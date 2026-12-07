<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Recipes and automation modules

# Recipes and automation: modules

Automates cloud resource synchronization, GitHub connections, custom triggers, and ledger actions.

[Open the live slate](https://app.slatebox.com/canvas/1d3436f8bb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_liamf7yvxicz["Recipes and automation"]
    ga_2i3hqdoax5cx["Common recipes<br>Shared recipes for scheduling and…"]
    ga_qbb4otnkidtl["Server recipes<br>Automates server actions and integrations"]
    ga_yeca6hoiuno7["Workflow and graph recipes<br>Recipes for changes and visual graphs"]
  end
  ga_qbb4otnkidtl -->|"uses"| ga_2i3hqdoax5cx
  ga_qbb4otnkidtl -->|"uses"| ga_yeca6hoiuno7
  ga_yeca6hoiuno7 -->|"uses"| ga_2i3hqdoax5cx
```

As of Slatebox/slatebox @ fa5ca14.

Recipes and automation: Automates cloud resource synchronization, GitHub connections, custom triggers, and ledger actions. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid.
