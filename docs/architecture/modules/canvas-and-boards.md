<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Canvas and boards modules

# Canvas and boards: modules

Contains the main board and slate components for editing, styling, nodes, workshops, projects and drawing tools.

[Open the live slate](https://app.slatebox.com/canvas/c793c88baf): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_3wfghc2vkmph["Canvas and boards"]
    ga_32oo33wbya2y["Agent<br>Agent presence, starters, and tasks"]
    ga_4swgfw556vlw["+10 more folders"]
    ga_7a5iuesdvpvn["Projects<br>Project organisation, courses, and moving…"]
    ga_bv6kqjlzhtmt["Node<br>Node shapes and quick actions"]
    ga_bxzvhtl6hccr["Ideas<br>Ideas bar and idea views"]
    ga_ks2cabdfhtfw["Voting<br>Voting bar and vote views"]
    ga_l2bzr766v3cm["Workshop<br>Workshop board chrome and preview"]
    ga_nsbhe5zf4uw2["Brand<br>Brand kit preview, colours, logos"]
    ga_p33bcw27cv64["Core Components<br>Shared board UI and collaboration components"]
    ga_pawbxdpkws24["Style Bar<br>Board, card, and line styling controls"]
    ga_vbmolstgge7r["Canvas<br>Canvas toolbars, docks, and bottom bar"]
    ga_zkcxl5rfdcxf["Slate<br>Main board slate surface components"]
  end
  ga_4swgfw556vlw <-->|"reads and writes / uses"| ga_p33bcw27cv64
  ga_7a5iuesdvpvn <-->|"shows"| ga_zkcxl5rfdcxf
  ga_l2bzr766v3cm -->|"uses"| ga_4swgfw556vlw
  ga_p33bcw27cv64 -->|"shows"| ga_32oo33wbya2y
  ga_p33bcw27cv64 -->|"shows"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_l2bzr766v3cm
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_zkcxl5rfdcxf
  ga_pawbxdpkws24 -->|"uses"| ga_4swgfw556vlw
  ga_pawbxdpkws24 -->|"shows"| ga_bv6kqjlzhtmt
  ga_vbmolstgge7r -->|"uses"| ga_4swgfw556vlw
  ga_vbmolstgge7r <-->|"reads and writes / shows"| ga_p33bcw27cv64
```
