<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Canvas and Boards modules

# Canvas and Boards: modules

Core board and canvas components, styling and node tools, plus projects, workshops, ideas, voting and personal boards.

[Open the live slate](https://app.slatebox.com/canvas/66bb840fdb): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_3wfghc2vkmph["Canvas and Boards"]
    ga_2pgtxxs4hffm["Ink<br>Ink tools and choices"]
    ga_34tqpeqlcwwk["Chat Cards<br>Connection, download and import cards"]
    ga_4swgfw556vlw["+3 more folders"]
    ga_7a5iuesdvpvn["Projects<br>Project and course organization dialogs"]
    ga_bv6kqjlzhtmt["Node<br>Node shapes and quick actions"]
    ga_bxzvhtl6hccr["Ideas<br>Ideas bar and views model"]
    ga_hzu5ics7ofgh["Learn<br>Courses, exercises and certificates UI"]
    ga_ks2cabdfhtfw["Voting<br>Voting bar and views model"]
    ga_l2bzr766v3cm["Workshop<br>Workshop chrome, rules and rendering"]
    ga_p33bcw27cv64["Core Components<br>Shared board UI and agent components"]
    ga_pawbxdpkws24["Style Bar<br>Board, card and line styling tools"]
    ga_zkcxl5rfdcxf["Slate<br>Export, import and diagram dialogs"]
  end
  ga_34tqpeqlcwwk -->|"shows"| ga_zkcxl5rfdcxf
  ga_hzu5ics7ofgh -->|"shows"| ga_7a5iuesdvpvn
  ga_hzu5ics7ofgh -->|"reads and writes"| ga_p33bcw27cv64
  ga_p33bcw27cv64 <-->|"shows / reads and writes"| ga_34tqpeqlcwwk
  ga_p33bcw27cv64 -->|"shows / reads and writes"| ga_7a5iuesdvpvn
  ga_p33bcw27cv64 -->|"reads and writes"| ga_bxzvhtl6hccr
  ga_p33bcw27cv64 -->|"reads and writes"| ga_ks2cabdfhtfw
  ga_pawbxdpkws24 -->|"uses"| ga_4swgfw556vlw
  ga_pawbxdpkws24 -->|"shows"| ga_bv6kqjlzhtmt
```
