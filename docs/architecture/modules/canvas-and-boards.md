<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Canvas and Boards modules

# Canvas and Boards: modules

Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.

[Open the live slate](https://app.slatebox.com/canvas/66bb840fdb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_3wfghc2vkmph["Canvas and Boards"]
    ga_2pgtxxs4hffm["Ink Drawing Tools<br>Drawing tools and ink choices"]
    ga_4swgfw556vlw["+2 more folders"]
    ga_75fsopncssad["Rooms<br>Room questions, reactions and tallies"]
    ga_7a5iuesdvpvn["Projects<br>Project organization, courses and libraries"]
    ga_bv6kqjlzhtmt["Node Shapes And Actions<br>Node shapes, quick actions, note creation"]
    ga_bxzvhtl6hccr["Ideas<br>Ideas bar and idea views"]
    ga_hzu5ics7ofgh["Learn<br>Courses, certificates and learning progress"]
    ga_ks2cabdfhtfw["Voting<br>Voting bar and vote views"]
    ga_l2bzr766v3cm["Workshop<br>Workshop boards, rules and conversations"]
    ga_p33bcw27cv64["Core Board Components<br>Shared canvas UI, agents, presence"]
    ga_pawbxdpkws24["Board Styling Toolbar<br>Tools for boards, cards, lines, colours"]
    ga_zkcxl5rfdcxf["Export And Import<br>Card export, diagram import, link protection"]
  end
  ga_bv6kqjlzhtmt -->|"uses"| ga_4swgfw556vlw
  ga_hzu5ics7ofgh -->|"shows"| ga_7a5iuesdvpvn
  ga_hzu5ics7ofgh -->|"reads and writes"| ga_p33bcw27cv64
  ga_p33bcw27cv64 -->|"reads and writes"| ga_75fsopncssad
  ga_p33bcw27cv64 -->|"shows / reads and writes"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 -->|"reads and writes"| ga_bxzvhtl6hccr
  ga_p33bcw27cv64 -->|"reads and writes"| ga_ks2cabdfhtfw
  ga_pawbxdpkws24 -->|"uses"| ga_4swgfw556vlw
  ga_pawbxdpkws24 -->|"shows"| ga_bv6kqjlzhtmt
```
