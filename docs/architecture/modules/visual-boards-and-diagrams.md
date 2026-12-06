<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main app service](../components/main-app-service.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Main app service](../components/main-app-service.md) › Visual boards and diagrams modules

# Visual boards and diagrams: modules

Builds diagrams, architecture views, infographics, Mermaid exports, presentations and library decks and slates.

[Open the live slate](https://app.slatebox.com/canvas/df5ddca7a2): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_bb25gjxhxtfq["Visual boards and diagrams"]
    ga_4eekzqzcr6o7("Mermaid<br>Exports boards as Mermaid diagrams")
    ga_5u2g2euc7y44("Infographics<br>Compiles infographic charts and comparisons")
    ga_63f72vullslf["Presentation Interface<br>Presentation and infographic export…"]
    ga_6vu5mcuhufhb[/"Architecture<br>Builds architecture views from GitHub"/]
    ga_7uf75qtbl2aw("Library Decks<br>Defines reusable library presentation decks")
    ga_echm5aosmfun["Server Infographics<br>Serves infographic plans and exports"]
    ga_ezakrtsyjuun["Library<br>Server library catalog and counters"]
    ga_g7h4gsl2amgj[/"Visual Board Actions<br>Handles board creation export planning"/]
    ga_myzngbfmyzlu["Diagram Import<br>Imports diagrams from external formats"]
    ga_ucwfdcplu33f("Library Slates<br>Defines reusable library slate templates")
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
  ga_g7h4gsl2amgj -->|"uses"| ga_5u2g2euc7y44
  ga_g7h4gsl2amgj -->|"shows"| ga_63f72vullslf
  ga_g7h4gsl2amgj -->|"reads and writes"| ga_echm5aosmfun
  ga_myzngbfmyzlu -->|"uses"| ga_4eekzqzcr6o7
  ga_ucwfdcplu33f -->|"calls"| ga_6vu5mcuhufhb
```
