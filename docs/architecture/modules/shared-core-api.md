<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Common data structures for element styling, visual templates, canvas slates, and presentation view layers.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+13 more folders"]
    ga_3fwwhmsioep6["Shared code<br>Common data structures and services"]
    ga_7h4fjqhj3iar["Interface<br>Presentation view layers interface"]
    ga_aqk2cblek6h7("Library slates<br>Canvas slate templates library")
    ga_eni2ufey5367[/"Architecture<br>Element styling and architecture context"/]
    ga_jkze4jqa2tpw("Rooms<br>Room layout and activity")
    ga_ryyxnabx4mf4("Library designs<br>Visual template designs library")
    ga_v5gfdhxb2536("Design<br>Visual design catalog elements")
    ga_wuofetxwzrc3["Repo map<br>Repository structure mapping graph"]
    ga_yks5zqsm23su("Draw link<br>Diagram drawing link logic")
    ga_ynldwzq756nw("Library talks<br>Talk presentation templates library")
    ga_zh52536vlupn("Library decks<br>Presentation deck templates library")
  end
  ga_3b3c352hunsm -->|"calls"| ga_eni2ufey5367
  ga_3fwwhmsioep6 <-->|"uses / reads and writes"| ga_3b3c352hunsm
  ga_3fwwhmsioep6 -->|"calls"| ga_eni2ufey5367
  ga_3fwwhmsioep6 <-->|"uses"| ga_v5gfdhxb2536
  ga_7h4fjqhj3iar -->|"reads and writes"| ga_3fwwhmsioep6
  ga_7h4fjqhj3iar -->|"uses"| ga_jkze4jqa2tpw
  ga_aqk2cblek6h7 -->|"calls"| ga_eni2ufey5367
  ga_jkze4jqa2tpw -->|"reads and writes"| ga_3fwwhmsioep6
  ga_ryyxnabx4mf4 -->|"uses"| ga_v5gfdhxb2536
  ga_wuofetxwzrc3 -->|"calls"| ga_eni2ufey5367
  ga_yks5zqsm23su -->|"uses"| ga_3b3c352hunsm
  ga_yks5zqsm23su -->|"reads and writes"| ga_3fwwhmsioep6
  ga_yks5zqsm23su -->|"calls"| ga_eni2ufey5367
```

As of Slatebox/slatebox @ b0f30ef.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

13 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
