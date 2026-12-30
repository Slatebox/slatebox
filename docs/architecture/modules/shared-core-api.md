<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Common data structures for element styling, visual templates, canvas slates, and presentation view layers.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+14 more folders"]
    ga_3fwwhmsioep6["Shared code<br>Core agent data and authentication"]
    ga_7h4fjqhj3iar["Presentation views<br>Presentation view and export layers"]
    ga_aqk2cblek6h7("Library slates<br>Canvas slate templates library")
    ga_eni2ufey5367[/"Architecture<br>Context, brand, and composition definitions"/]
    ga_jkze4jqa2tpw("Rooms<br>Room activity, layout, and limits")
    ga_pi2hxyhbgjvx("Content making<br>Phrase and content creation helpers")
    ga_ryyxnabx4mf4("Library designs<br>Reusable visual design templates library")
    ga_v5gfdhxb2536("Design<br>Element styling and design data")
    ga_wuofetxwzrc3["Repo map<br>Repository graph and layout mapping"]
    ga_ynldwzq756nw("Library talks<br>Reusable talk presentation templates")
    ga_zh52536vlupn("Library decks<br>Reusable presentation deck templates")
  end
  ga_3b3c352hunsm -->|"calls"| ga_eni2ufey5367
  ga_3fwwhmsioep6 <-->|"uses / reads and writes"| ga_3b3c352hunsm
  ga_3fwwhmsioep6 -->|"calls"| ga_eni2ufey5367
  ga_3fwwhmsioep6 <-->|"uses / reads and writes"| ga_v5gfdhxb2536
  ga_7h4fjqhj3iar -->|"reads and writes"| ga_3fwwhmsioep6
  ga_aqk2cblek6h7 -->|"calls"| ga_eni2ufey5367
  ga_jkze4jqa2tpw -->|"reads and writes"| ga_3fwwhmsioep6
  ga_ryyxnabx4mf4 -->|"uses"| ga_v5gfdhxb2536
  ga_v5gfdhxb2536 <-->|"uses"| ga_pi2hxyhbgjvx
  ga_wuofetxwzrc3 -->|"calls"| ga_eni2ufey5367
  ga_ynldwzq756nw -->|"calls"| ga_eni2ufey5367
  ga_zh52536vlupn -->|"uses"| ga_3b3c352hunsm
  ga_zh52536vlupn -->|"calls"| ga_eni2ufey5367
  ga_zh52536vlupn -->|"uses"| ga_ynldwzq756nw
```

As of Slatebox/slatebox @ aac3fe0.

Shared core API: Common data structures for element styling, visual templates, canvas slates, and presentation view layers. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

14 smaller folders are shown together as one box.

Not drawn: more imports between these folders.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
