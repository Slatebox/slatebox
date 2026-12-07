<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Infographics and diagrams modules

# Infographics and diagrams: modules

Imports and compiles visual assets from sources like Mermaid, Excalidraw, and PowerPoint.

[Open the live slate](https://app.slatebox.com/canvas/0d38946e41): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_is43hdssrdad["Infographics and diagrams"]
    ga_hnqsjrcv7rte("Infographics<br>Compiles and #115;tyles infographic elements")
    ga_i5yw7gxmonwa["Server infographics<br>Manages infographic data and configurations"]
    ga_lnsi6hvzyxwu[/"Visual asset actions<br>Executes creation and export actions"/]
    ga_lp5ips2hwfmq("Mermaid<br>Handles Mermaid diagram layout exports")
    ga_zlnco6hsybhg["Diagram import<br>Imports diagrams from external sources"]
  end
  ga_i5yw7gxmonwa -->|"uses"| ga_hnqsjrcv7rte
  ga_lnsi6hvzyxwu -->|"uses"| ga_hnqsjrcv7rte
  ga_lnsi6hvzyxwu -->|"reads and writes"| ga_i5yw7gxmonwa
  ga_zlnco6hsybhg -->|"uses"| ga_lp5ips2hwfmq
```

As of Slatebox/slatebox @ df0c936.

Infographics and diagrams: Imports and compiles visual assets from sources like Mermaid, Excalidraw, and PowerPoint. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
