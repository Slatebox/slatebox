<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Boards Library and Content modules

# Boards Library and Content: modules

Manages projects, board libraries, shapes, onboarding, voting, feedback, and walkthroughs.

[Open the live slate](https://app.slatebox.com/canvas/30d50903fd): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_4yjwrwnz7ll5["Boards Library and Content"]
    ga_ek25mrmfyu2i["Feedback<br>Collects feedback and feedback screenshots"]
    ga_mgxaz463z55c["Voting<br>Manages votes and voting notes"]
    ga_pigaqe73xbku["Shape Library<br>Manages shapes and icon search"]
    ga_qe7aj55mslm6["Onboarding Start Content<br>Provides interview talk and tile content"]
    ga_qhcmwm6kez5f["Walkthroughs<br>Manages walkthroughs audio and transcripts"]
    ga_vjkecixgd42q["Board Library<br>Manages board library items and counters"]
    ga_zcmiroqeoxy2[/"Projects<br>Handles project access and organization"/]
  end

  ga_ek25mrmfyu2i ~~~ ga_mgxaz463z55c
  ga_pigaqe73xbku ~~~ ga_qe7aj55mslm6
  ga_qhcmwm6kez5f ~~~ ga_vjkecixgd42q
```
