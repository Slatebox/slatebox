<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Usage and Voice modules

# Usage and Voice: modules

Tracks usage and allowances and supports voice metering, relay and walkthrough transcription.

[Open the live slate](https://app.slatebox.com/canvas/b5e4cf670e): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_cnlmebgkiuhi["Usage and Voice"]
    ga_fkwl5k3upjpl[/"Usage and Allowances<br>Tracks usage, allowances, holds and ledger"/]
    ga_hptaq63552pf["Walkthrough Transcription<br>Transcribes and summarizes walkthrough audio"]
    ga_x53a4a67tfp7["Voice Sessions<br>Manages voice sessions, tickets and metering"]
  end
  ga_hptaq63552pf -->|"calls"| ga_fkwl5k3upjpl
  ga_x53a4a67tfp7 -->|"calls"| ga_fkwl5k3upjpl
```
