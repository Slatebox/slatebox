<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Recipes Engine modules

# Recipes Engine: modules

Runs the server-side recipe engine, vendor connections and webhook handling that generate boards from external sources.

[Open the live slate](https://app.slatebox.com/canvas/e027761ce4): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wqt4ehw2noro["Recipes Engine"]
    ga_dltfoarbv3t5["Shared Recipe Infrastructure<br>Shared events, manifests, cron, text"]
    ga_qfrouchojjux["Server Recipe Engine<br>Executes recipes via vendor connections"]
    ga_wz4itcxqftly["Core Recipe Rendering<br>Compiles schemas and renders boards"]
  end
  ga_qfrouchojjux -->|"uses"| ga_dltfoarbv3t5
  ga_qfrouchojjux -->|"uses"| ga_wz4itcxqftly
  ga_wz4itcxqftly -->|"uses"| ga_dltfoarbv3t5
```
