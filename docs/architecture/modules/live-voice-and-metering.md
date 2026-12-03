<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application Server](../components/application-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Application Server](../components/application-server.md) › Live Voice and Metering modules

# Live Voice and Metering: modules

Supports enterprise live collaboration sessions, Zoom integration, speech transcription and synced cards.

[Open the live slate](https://app.slatebox.com/canvas/98d8683c5d): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_hkyuh24zwwsk["Live Voice and Metering"]
    ga_5ynnjrpqlxot("Live Session Core<br>Shared live listening and session logic")
    ga_6zhscxwec3nf["Synced cards<br>Server synced card boards and cards"]
    ga_txgy5sfvfjdw["Live Metering Entitlements<br>Metering entitlements and Zoom integration…"]
  end
  ga_txgy5sfvfjdw -->|"uses"| ga_5ynnjrpqlxot
```
