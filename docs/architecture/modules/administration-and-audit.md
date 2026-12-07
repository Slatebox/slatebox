<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [User interface](../components/user-interface.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [User interface](../components/user-interface.md) › Administration and audit modules

# Administration and audit: modules

Provides management consoles for system updates, agent usage monitoring, audit logging, and developer tools.

[Open the live slate](https://app.slatebox.com/canvas/d8cbeea3a1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_v5e334syfpbt["Administration and audit"]
    ga_724pngh442su["Agent and builder limitations<br>Controls agent and course building limits"]
    ga_a3ll3ogatxnr["Platform updates<br>Controls and displays platform patches"]
    ga_ga2lemi3cc2h["Core dashboard metrics<br>Maintains queues, cloud connections, and…"]
    ga_gjo65ipywnqs["Admin overview and audit<br>Provides administrative overview and…"]
    ga_gubgkyfctblf["System registration<br>Handles platform and license registration"]
    ga_rkucfn5rdeto["User feedback<br>Displays user feedback and views"]
  end
  ga_ga2lemi3cc2h -->|"shows"| ga_gubgkyfctblf
  ga_gjo65ipywnqs -->|"shows"| ga_ga2lemi3cc2h
```

As of Slatebox/slatebox @ fa5ca14.

Administration and audit: Controls administrative consoles, agent limits, course building limits, and platform patches. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): website by Selot Lo.
