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
    ga_3fwwhmsioep6["Shared code<br>Core agent and agent data collections"]
    ga_7h4fjqhj3iar["Presentation interface<br>Presentation artwork compose export layers"]
    ga_aqk2cblek6h7("Library slates<br>Canvas slate templates for planning")
    ga_dhbastihobjn["Vendor icons<br>Vendor services icons and legend"]
    ga_eni2ufey5367[/"Architecture<br>Architecture elements and evidence…"/]
    ga_jkze4jqa2tpw("Rooms<br>Collaboration activity questions reactions…")
    ga_p3tuoeendql6("Diagram export<br>Exports diagrams to external tools")
    ga_wuofetxwzrc3["Repo map<br>Repository graph layout and manifests"]
    ga_yks5zqsm23su("Diagram slate linking<br>Links diagrams to canvas slates")
    ga_z2f4hzr6m5x5["Security<br>Security models sources templates views"]
    ga_zh52536vlupn("Library decks<br>Reusable presentation decks and listings")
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

As of Slatebox/slatebox @ 48be5a8.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

7 smaller folders are shown together as one box.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
