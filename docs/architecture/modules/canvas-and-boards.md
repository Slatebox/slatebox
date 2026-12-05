<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Canvas and Boards modules

# Canvas and Boards: modules

Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.

[Open the live slate](https://app.slatebox.com/canvas/66bb840fdb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_3wfghc2vkmph["Canvas and Boards"]
    ga_34tqpeqlcwwk["Chat cards<br>Connect download embed and facilitation…"]
    ga_4swgfw556vlw["+3 more folders"]
    ga_75fsopncssad["Rooms<br>Live room chrome codes and tallies"]
    ga_7a5iuesdvpvn["Projects<br>Project folders courses and moving boards"]
    ga_bv6kqjlzhtmt["Node Tools<br>Node shapes quick actions and creation"]
    ga_bxzvhtl6hccr["Ideas<br>Ideas bar and views for slates"]
    ga_hzu5ics7ofgh["Learn<br>Courses exercises certificates and…"]
    ga_ks2cabdfhtfw["Voting<br>Voting bar and views for slates"]
    ga_l2bzr766v3cm["Workshop<br>Workshop chrome rules conversation and…"]
    ga_p33bcw27cv64["Core Components<br>Top-level shared board UI elements"]
    ga_pawbxdpkws24["Styling Toolbar<br>Board card line styling tools"]
    ga_zkcxl5rfdcxf["Slate Import Export<br>Export cards import diagrams review states"]
  end
  ga_34tqpeqlcwwk -->|"shows"| ga_zkcxl5rfdcxf
  ga_hzu5ics7ofgh -->|"shows"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_34tqpeqlcwwk
  ga_p33bcw27cv64 -->|"reads and writes"| ga_75fsopncssad
  ga_p33bcw27cv64 -->|"shows / reads and writes"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 -->|"reads and writes"| ga_bxzvhtl6hccr
  ga_p33bcw27cv64 -->|"reads and writes"| ga_ks2cabdfhtfw
  ga_pawbxdpkws24 -->|"uses"| ga_4swgfw556vlw
  ga_pawbxdpkws24 -->|"shows"| ga_bv6kqjlzhtmt
```
