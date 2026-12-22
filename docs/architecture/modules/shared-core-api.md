<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Common data structures for element styling, visual templates, canvas slates, and presentation view layers.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+7 more folders"]
    ga_3fwwhmsioep6["Shared agent data<br>Agent presence, agents, auth collections"]
    ga_7h4fjqhj3iar["Presentation view layer<br>Presentation art and export views"]
    ga_aqk2cblek6h7("Library slates<br>Slate templates for meetings")
    ga_dhbastihobjn["Vendor icons<br>Icons, legend, service manifest"]
    ga_eni2ufey5367[/"Architecture context<br>Element look, context, compose evidence"/]
    ga_jkze4jqa2tpw("Rooms<br>Activity, layout, limits, reactions")
    ga_p3tuoeendql6("Diagram export<br>Export diagrams to formats")
    ga_wuofetxwzrc3["Repo map<br>Graph, layout, parts mapping"]
    ga_yks5zqsm23su("Draw link<br>Arrange, read, link drawings")
    ga_z2f4hzr6m5x5["Security<br>Security model, sources, views"]
    ga_zh52536vlupn("Library decks<br>Deck templates and kits")
  end
  ga_3fwwhmsioep6 -->|"uses"| ga_dhbastihobjn
  ga_3fwwhmsioep6 -->|"calls"| ga_eni2ufey5367
  ga_7h4fjqhj3iar -->|"reads and writes"| ga_3fwwhmsioep6
  ga_7h4fjqhj3iar -->|"uses"| ga_jkze4jqa2tpw
  ga_aqk2cblek6h7 -->|"calls"| ga_eni2ufey5367
  ga_jkze4jqa2tpw -->|"reads and writes"| ga_3fwwhmsioep6
  ga_wuofetxwzrc3 -->|"calls"| ga_eni2ufey5367
  ga_yks5zqsm23su -->|"reads and writes"| ga_3fwwhmsioep6
  ga_yks5zqsm23su -->|"uses"| ga_dhbastihobjn
  ga_yks5zqsm23su -->|"calls"| ga_eni2ufey5367
  ga_z2f4hzr6m5x5 -->|"calls"| ga_eni2ufey5367
  ga_zh52536vlupn -->|"reads and writes"| ga_3fwwhmsioep6
  ga_zh52536vlupn -->|"calls"| ga_eni2ufey5367
```

As of Slatebox/slatebox @ f385301.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

7 smaller folders are shown together as one box.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
