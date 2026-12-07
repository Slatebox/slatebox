<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Collaboration and projects modules

# Collaboration and projects: modules

Manages user projects, collaborative rooms, voice communication relays, and workspace export packages.

[Open the live slate](https://app.slatebox.com/canvas/7f5d3ed46e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_sdldgrobz22a["Collaboration and projects"]
    ga_3vqzdnpuku35["Voice<br>Manages voice sessions and tickets"]
    ga_hj3ld4ucrw2u["Library<br>Manages library counters and edits"]
    ga_i5qsojihsyzw[/"Projects<br>Manages user projects and access"/]
    ga_mbdy4qvvugob["Rooms<br>Manages collaborative rooms and questions"]
    ga_n65hrkfy6kzr("Profile<br>Imports profiles and manages integrations")
    ga_nfcfosb4hhqn["Team export<br>Handles team exports and imports"]
  end
  ga_3vqzdnpuku35 -->|"uses"| ga_n65hrkfy6kzr
  ga_hj3ld4ucrw2u <-->|"reads and writes"| ga_nfcfosb4hhqn
```

As of Slatebox/slatebox @ df0c936.

Collaboration and projects: Manages user projects, collaborative rooms, voice communication relays, and workspace export packages. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
