<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Diagrams and Architecture modules

# Diagrams and Architecture: modules

Imports, exports, and analyses diagrams and architecture for boards and presentations.

[Open the live slate](https://app.slatebox.com/canvas/0b1b0fc8b0): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_qbhke56cwqjt["Diagrams and Architecture"]
    ga_3exhuke3tj33[/"Architecture Analysis<br>Analyzes architecture, dependencies, and…"/]
    ga_4axovh6k2t63["Diagram import<br>Imports diagrams from various formats"]
    ga_bytrg4m7xihd["Presentation Interface<br>Creates presentation art and layouts"]
    ga_ptqsmusvzokp("Diagram export<br>Exports diagrams to various formats")
    ga_tkrnb65sro6d("Mermaid Export<br>Exports and lays out Mermaid diagrams")
  end
  ga_3exhuke3tj33 <-->|"uses / calls"| ga_tkrnb65sro6d
  ga_4axovh6k2t63 -->|"uses"| ga_tkrnb65sro6d
  ga_ptqsmusvzokp -->|"uses"| ga_tkrnb65sro6d
```
