<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Common data structures for element styling, visual templates, canvas slates, and presentation view layers.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+6 more folders"]
    ga_3fwwhmsioep6["Shared data collections<br>Common collections for agents"]
    ga_7h4fjqhj3iar["Presentation view layers<br>Presentation visuals and exported…"]
    ga_aqk2cblek6h7("Library slates<br>Reusable canvas slate templates")
    ga_dhbastihobjn["Vendor icons<br>Icons for external vendor services"]
    ga_eni2ufey5367[/"Architecture element styling<br>Architecture context and element styling"/]
    ga_jkze4jqa2tpw("Rooms<br>Room activity, layout, and limits")
    ga_p3tuoeendql6("Diagram export<br>Exports diagrams to external formats")
    ga_ydbwukr2ig6h["Billing<br>Payment routes and top-ups"]
    ga_yks5zqsm23su("Diagram slate linking<br>Links diagrams, marks, and slates")
    ga_z2f4hzr6m5x5["Security<br>Security models, sources, and views"]
    ga_zh52536vlupn("Library decks<br>Reusable presentation deck templates")
  end
  ga_3fwwhmsioep6 -->|"uses"| ga_dhbastihobjn
  ga_3fwwhmsioep6 -->|"calls"| ga_eni2ufey5367
  ga_7h4fjqhj3iar -->|"reads and writes"| ga_3fwwhmsioep6
  ga_7h4fjqhj3iar -->|"uses"| ga_jkze4jqa2tpw
  ga_aqk2cblek6h7 -->|"calls"| ga_eni2ufey5367
  ga_jkze4jqa2tpw -->|"reads and writes"| ga_3fwwhmsioep6
  ga_yks5zqsm23su -->|"reads and writes"| ga_3fwwhmsioep6
  ga_yks5zqsm23su -->|"uses"| ga_dhbastihobjn
  ga_yks5zqsm23su -->|"calls"| ga_eni2ufey5367
  ga_z2f4hzr6m5x5 -->|"calls"| ga_eni2ufey5367
  ga_zh52536vlupn -->|"calls"| ga_eni2ufey5367
```

As of Slatebox/slatebox @ 4b8df87.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

6 smaller folders are shown together as one box.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, Speedometer by Rizalwale, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
