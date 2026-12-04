<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Diagrams and Architecture modules

# Diagrams and Architecture: modules

Imports diagrams and creates, renders and exports infographics, Mermaid diagrams and presentation visuals.

[Open the live slate](https://app.slatebox.com/canvas/0b1b0fc8b0): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_qbhke56cwqjt["Diagrams and Architecture"]
    ga_3exhuke3tj33[/"Architecture<br>Analyzes codebase structure and elements"/]
    ga_4axovh6k2t63["Diagram Import<br>Imports external diagram formats and sources"]
    ga_bytrg4m7xihd["Presentation Visuals<br>Builds presentation and export visuals"]
    ga_emtsoeio6klq["Infographic Management<br>Manages infographic plans, content and…"]
    ga_etlradm56kr7[/"Infographic Actions<br>Creates, gets and exports infographics"/]
    ga_md6z332hb5am("Infographics<br>Renders charts and infographic visual parts")
    ga_tkrnb65sro6d("Mermaid<br>Creates and exports Mermaid diagrams")
  end
  ga_3exhuke3tj33 <-->|"uses / calls"| ga_tkrnb65sro6d
  ga_4axovh6k2t63 -->|"uses"| ga_tkrnb65sro6d
  ga_bytrg4m7xihd -->|"uses"| ga_md6z332hb5am
  ga_emtsoeio6klq -->|"shows"| ga_bytrg4m7xihd
  ga_emtsoeio6klq -->|"uses"| ga_md6z332hb5am
  ga_etlradm56kr7 -->|"shows"| ga_bytrg4m7xihd
  ga_etlradm56kr7 -->|"reads and writes"| ga_emtsoeio6klq
  ga_etlradm56kr7 -->|"uses"| ga_md6z332hb5am
  ga_md6z332hb5am -->|"calls"| ga_3exhuke3tj33
```
