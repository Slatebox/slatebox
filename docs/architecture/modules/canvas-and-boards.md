<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Canvas and Boards modules

# Canvas and Boards: modules

Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.

[Open the live slate](https://app.slatebox.com/canvas/66bb840fdb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_3wfghc2vkmph["Canvas and Boards"]
    ga_32oo33wbya2y["Agent<br>Agent presence starters and tasks"]
    ga_33zkyb4se6uz["Guest<br>Guest start and save prompts"]
    ga_4swgfw556vlw["+10 more folders"]
    ga_7a5iuesdvpvn["Projects<br>Project organization sharing and folders"]
    ga_bv6kqjlzhtmt["Node<br>Node shapes actions and notes"]
    ga_bxzvhtl6hccr["Ideas<br>Ideas bar and saved views"]
    ga_ks2cabdfhtfw["Voting<br>Voting bar and saved views"]
    ga_l2bzr766v3cm["Workshop<br>Workshop board chrome and conversation"]
    ga_p33bcw27cv64["Core Components<br>General board and canvas UI elements"]
    ga_pawbxdpkws24["Style Bar<br>Board card and line styling tools"]
    ga_vbmolstgge7r["Canvas<br>Canvas toolbar and dock controls"]
    ga_zkcxl5rfdcxf["Slate<br>Slate board interface and helpers"]
  end
  ga_4swgfw556vlw <-->|"reads and writes / uses"| ga_p33bcw27cv64
  ga_7a5iuesdvpvn <-->|"shows"| ga_zkcxl5rfdcxf
  ga_p33bcw27cv64 -->|"shows"| ga_32oo33wbya2y
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_33zkyb4se6uz
  ga_p33bcw27cv64 -->|"shows"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_l2bzr766v3cm
  ga_pawbxdpkws24 -->|"uses"| ga_4swgfw556vlw
  ga_pawbxdpkws24 -->|"shows"| ga_bv6kqjlzhtmt
  ga_vbmolstgge7r -->|"uses"| ga_4swgfw556vlw
  ga_vbmolstgge7r -->|"reads and writes"| ga_p33bcw27cv64
  ga_zkcxl5rfdcxf <-->|"reads and writes / shows"| ga_p33bcw27cv64
```
