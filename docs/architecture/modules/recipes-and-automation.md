<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main app service](../components/main-app-service.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Main app service](../components/main-app-service.md) › Recipes and Automation modules

# Recipes and Automation: modules

Automates recipes that pull GitHub, Slack, cloud, sheet and architecture data into boards and other outputs.

[Open the live slate](https://app.slatebox.com/canvas/1d3436f8bb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_liamf7yvxicz["Recipes and Automation"]
    ga_2i3hqdoax5cx["Shared Recipe Utilities<br>Shared scheduling manifests events and…"]
    ga_5gp46dan42g4["Infrastructure Reporting Agent<br>Reports infrastructure data for recipes"]
    ga_qbb4otnkidtl["Server Recipe Management<br>Server handling actions contexts and…"]
    ga_yeca6hoiuno7["Recipe Views and Graphs<br>Recipes rendering GitHub and Linear data"]
  end
  ga_qbb4otnkidtl -->|"uses"| ga_2i3hqdoax5cx
  ga_qbb4otnkidtl -->|"uses"| ga_yeca6hoiuno7
  ga_yeca6hoiuno7 -->|"uses"| ga_2i3hqdoax5cx
```
