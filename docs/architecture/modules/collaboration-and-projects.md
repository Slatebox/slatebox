<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Collaboration and projects modules

# Collaboration and projects: modules

Manages user projects, collaborative rooms, voice communication relays, and workspace export packages.

[Open the live slate](https://app.slatebox.com/canvas/7f5d3ed46e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_sdldgrobz22a["Collaboration and projects"]
    ga_3vqzdnpuku35["Voice<br>Voice sessions via Gemini and OpenAI"]
    ga_hj3ld4ucrw2u["Content library<br>Catalog of boards, decks, components"]
    ga_i5qsojihsyzw[/"Projects<br>User projects access and organization"/]
    ga_mbdy4qvvugob["Rooms<br>Room joining, questions, asks and feeds"]
    ga_n65hrkfy6kzr["Profile import<br>Imports and stores profile sources"]
    ga_nfcfosb4hhqn["Team export import<br>Team workspace export, import, transfer"]
  end
  ga_3vqzdnpuku35 -->|"uses"| ga_n65hrkfy6kzr
  ga_hj3ld4ucrw2u <-->|"reads and writes"| ga_nfcfosb4hhqn
```

As of Slatebox/slatebox @ 76940f9.

Collaboration and projects: Manages user projects, collaborative rooms, voice communication relays, and workspace export packages. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, code by BlockSurvey, hierarchy by Stephen Copinger.
