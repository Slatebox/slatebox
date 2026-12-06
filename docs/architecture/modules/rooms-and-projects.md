<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Main application server](../components/main-application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Main application server](../components/main-application-server.md) › Rooms and projects modules

# Rooms and projects: modules

Provides rooms, projects and team export for organizing collaborative work and its files.

[Open the live slate](https://app.slatebox.com/canvas/abdb9b0ae0): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_nlgk3xe6vfxi["Rooms and projects"]
    ga_d43f2xuaf4b4[/"Projects<br>Project access organization and core logic"/]
    ga_lnf7d53ddpd7("Rooms<br>Common room activity layout and limits")
    ga_ukn2afsm5v5v["Server rooms<br>Room collections routes and join handling"]
    ga_xcjj7qpiakoh["Team export<br>Team export import and transfer archive"]
  end
  ga_ukn2afsm5v5v -->|"uses"| ga_lnf7d53ddpd7
```

As of Slatebox/slatebox @ 655f45b.

Rooms and projects: Provides rooms, projects and team export for organizing collaborative work and its files. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Server by YOSHA, code by BlockSurvey, hierarchy by Stephen Copinger.
