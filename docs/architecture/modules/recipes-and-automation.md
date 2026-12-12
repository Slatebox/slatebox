<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Recipes and automation modules

# Recipes and automation: modules

Workflows and webhooks to synchronize external platforms like GitHub and Slack directly with workspaces.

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

As of Slatebox/slatebox @ 76940f9.

Recipes and automation: Workflows and webhooks to synchronize external platforms like GitHub and Slack directly with workspaces. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid.
