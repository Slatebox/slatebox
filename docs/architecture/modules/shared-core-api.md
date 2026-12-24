<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Common data structures for element styling, visual templates, canvas slates, and presentation view layers.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+9 more folders"]
    ga_3fwwhmsioep6["Shared code<br>Agents models and auth helpers"]
    ga_7h4fjqhj3iar["Presentation view layers<br>Presentation artwork and composition UI"]
    ga_aqk2cblek6h7("Library slates<br>Canvas slate template library")
    ga_eni2ufey5367[/"Architecture<br>Element styling and architecture context"/]
    ga_jkze4jqa2tpw("Rooms<br>Room activity layout and limits")
    ga_p3tuoeendql6("Diagram export<br>Export diagrams to formats")
    ga_wuofetxwzrc3["Repo map<br>Repository structure graph and layout"]
    ga_yks5zqsm23su("Draw link<br>Diagram slate linking and styling")
    ga_ynldwzq756nw("Library talks<br>Talk presentation template collection")
    ga_z2f4hzr6m5x5["Security<br>Security models sources and views"]
    ga_zh52536vlupn("Library decks<br>Presentation deck template collection")
  end
  ga_3fwwhmsioep6 <-->|"uses / reads and writes"| ga_3b3c352hunsm
  ga_3fwwhmsioep6 -->|"calls"| ga_eni2ufey5367
  ga_3fwwhmsioep6 -->|"uses"| ga_ynldwzq756nw
  ga_7h4fjqhj3iar -->|"reads and writes"| ga_3fwwhmsioep6
  ga_7h4fjqhj3iar -->|"uses"| ga_jkze4jqa2tpw
  ga_aqk2cblek6h7 -->|"calls"| ga_eni2ufey5367
  ga_jkze4jqa2tpw -->|"reads and writes"| ga_3fwwhmsioep6
  ga_wuofetxwzrc3 -->|"calls"| ga_eni2ufey5367
  ga_yks5zqsm23su -->|"uses"| ga_3b3c352hunsm
  ga_yks5zqsm23su -->|"reads and writes"| ga_3fwwhmsioep6
  ga_yks5zqsm23su -->|"calls"| ga_eni2ufey5367
  ga_ynldwzq756nw -->|"uses"| ga_3b3c352hunsm
  ga_zh52536vlupn -->|"calls"| ga_eni2ufey5367
```

As of Slatebox/slatebox @ b28a19e.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

9 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
