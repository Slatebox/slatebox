<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Recipes and Templates modules

# Recipes and Templates: modules

Contains individual integration recipes that sync and render boards from GitHub, Slack, Google, Linear and architecture sources.

[Open the live slate](https://app.slatebox.com/canvas/cd807ed5bd): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_2oj4gvzpuac5["Recipes and Templates"]
    ga_4435qmy7t7q3["GitHub mermaid sync<br>Syncs Mermaid pages from GitHub"]
    ga_5t4456s56bbr["GitHub code<br>Shared GitHub code impact analysis"]
    ga_5tatc2i4db4z("GitHub infrastructure<br>Scans GitHub infrastructure drift and…")
    ga_blns6sowm5be("Linear roadmap<br>Renders Linear roadmap board")
    ga_cfaad4zrywlt("Linear cycle board<br>Renders Linear cycle board")
    ga_gdyshk3uzh2v["Linear release map<br>Renders Linear release map board"]
    ga_jqsjxlozyu2z("GitHub PR impact<br>Renders GitHub pull request impact")
    ga_mbocpxfuydej["GitHub architecture<br>Renders architecture boards from GitHub"]
    ga_mnjf5t6peiio("Google design doc<br>Renders board from Google Doc")
    ga_mnk6tv3qbopd("Slack ledger<br>Folds Slack channel signals over time")
    ga_pwfisukohft4("Google sheet board<br>Renders board from Google Sheet")
    ga_twn5fxkecnnt["+6 more folders"]
  end
  ga_5tatc2i4db4z -->|"uses"| ga_5t4456s56bbr
  ga_blns6sowm5be -->|"uses"| ga_twn5fxkecnnt
  ga_cfaad4zrywlt -->|"uses"| ga_twn5fxkecnnt
  ga_gdyshk3uzh2v -->|"uses"| ga_twn5fxkecnnt
  ga_jqsjxlozyu2z -->|"uses"| ga_5t4456s56bbr
  ga_mbocpxfuydej -->|"uses"| ga_5t4456s56bbr
  ga_twn5fxkecnnt -->|"uses"| ga_mnk6tv3qbopd
```
