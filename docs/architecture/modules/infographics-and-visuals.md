<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Infographics and visuals modules

# Infographics and visuals: modules

Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls.

[Open the live slate](https://app.slatebox.com/canvas/e0e2d54f13): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_g2utbyaldcfe["Infographics and visuals"]
    ga_3x64ezgfv62w["Diagram import"]
    ga_52uwn7x26rfs["Voice<br>data: voiceSessions, voiceTickets"]
    ga_6ubclzht6z74["Server infographics<br>data: infographicHeroUses, infographicPlans"]
    ga_bhujqwehryvr("Infographics")
    ga_hinn2dtjqkp5["Interface"]
    ga_kjh5r23wolxy["Library<br>data: libraryCounters"]
  end
  ga_6ubclzht6z74 -->|"uses"| ga_bhujqwehryvr
  ga_6ubclzht6z74 -->|"shows"| ga_hinn2dtjqkp5
  ga_hinn2dtjqkp5 -->|"uses"| ga_bhujqwehryvr
  ga_kjh5r23wolxy -->|"uses"| ga_bhujqwehryvr
```

As of Slatebox/slatebox @ 83d6113.

Infographics and visuals: Builds slide presentations, imports raw diagram scripts, manages layouts, and governs native voice controls. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, hierarchy by Stephen Copinger, website by Selot Lo.
