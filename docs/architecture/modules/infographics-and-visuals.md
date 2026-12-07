<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Infographics and visuals modules

# Infographics and visuals: modules

Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls.

[Open the live slate](https://app.slatebox.com/canvas/e0e2d54f13): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_g2utbyaldcfe["Infographics and visuals"]
    ga_3x64ezgfv62w["Diagram import<br>Imports graphs and external drawings"]
    ga_52uwn7x26rfs["Voice controls<br>Manages voice sessions and integrations"]
    ga_6ubclzht6z74["Infographic management<br>Handles infographic edits and exports"]
    ga_bhujqwehryvr("Infographic structures<br>Compiles infographic charts and layouts")
    ga_hinn2dtjqkp5["Presentation interface<br>Provides interactive presentation user…"]
    ga_kjh5r23wolxy["Presentation library<br>Manages presentation decks and collections"]
  end
  ga_6ubclzht6z74 -->|"uses"| ga_bhujqwehryvr
  ga_6ubclzht6z74 -->|"shows"| ga_hinn2dtjqkp5
  ga_hinn2dtjqkp5 -->|"uses"| ga_bhujqwehryvr
  ga_kjh5r23wolxy -->|"uses"| ga_bhujqwehryvr
```

As of Slatebox/slatebox @ 6f5105c.

Infographics and visuals: Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
