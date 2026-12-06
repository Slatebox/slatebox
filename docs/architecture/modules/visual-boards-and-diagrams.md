<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Visual boards and diagrams modules

# Visual boards and diagrams: modules

Builds library decks, slates and presentations and creates infographics, architecture diagrams, Mermaid charts, and imported diagram files.

[Open the live slate](https://app.slatebox.com/canvas/df5ddca7a2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_bb25gjxhxtfq["Visual boards and diagrams"]
    ga_4eekzqzcr6o7("Mermaid<br>Creates Mermaid charts and exports")
    ga_5u2g2euc7y44("Infographics<br>Compiles infographic charts and layouts")
    ga_63f72vullslf["Presentation Interface<br>Builds presentation visuals and exports"]
    ga_6vu5mcuhufhb[/"Architecture<br>Creates architecture diagrams from evidence"/]
    ga_7uf75qtbl2aw("Library decks<br>Defines presentation deck templates")
    ga_echm5aosmfun["Infographic Management<br>Manages infographic plans and exports"]
    ga_ezakrtsyjuun["Library Management<br>Manages library boards and counters"]
    ga_myzngbfmyzlu["Diagram import<br>Imports external diagram files"]
    ga_ucwfdcplu33f("Library slates<br>Plans library slate meetings")
  end
  ga_4eekzqzcr6o7 <-->|"calls / uses"| ga_6vu5mcuhufhb
  ga_5u2g2euc7y44 -->|"calls"| ga_6vu5mcuhufhb
  ga_63f72vullslf -->|"uses"| ga_5u2g2euc7y44
  ga_7uf75qtbl2aw -->|"calls"| ga_6vu5mcuhufhb
  ga_echm5aosmfun -->|"uses"| ga_5u2g2euc7y44
  ga_echm5aosmfun -->|"shows"| ga_63f72vullslf
  ga_ezakrtsyjuun -->|"uses"| ga_5u2g2euc7y44
  ga_ezakrtsyjuun -->|"uses"| ga_7uf75qtbl2aw
  ga_ezakrtsyjuun -->|"uses"| ga_ucwfdcplu33f
  ga_myzngbfmyzlu -->|"uses"| ga_4eekzqzcr6o7
  ga_ucwfdcplu33f -->|"calls"| ga_6vu5mcuhufhb
```

As of Slatebox/slatebox @ 655f45b.

Visual boards and diagrams: Builds library decks, slates and presentations and creates infographics, architecture diagrams, Mermaid charts, and imported diagram files. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger, website by Selot Lo.
