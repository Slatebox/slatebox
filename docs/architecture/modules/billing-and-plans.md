<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser app](../components/browser-app.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser app](../components/browser-app.md) › Billing and Plans modules

# Billing and Plans: modules

Shows balances, credits and charges and guides users through paying, managing plans and business billing.

[Open the live slate](https://app.slatebox.com/canvas/189acd3450): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_5xnmq27l3m24["Billing and Plans"]
    ga_3kgemnebm7gx("Pro Plans<br>Lists pro plan prices")
    ga_fqizlnocbnun["Business Billing<br>Lists business billing catalog items"]
    ga_hbmz2pxmro6v["Billing Interface<br>Shows balances charges credits panels"]
    ga_r2abnv7nn7ev["Billing Next Step<br>Determines users next billing step"]
  end
  ga_hbmz2pxmro6v -->|"uses"| ga_3kgemnebm7gx
  ga_hbmz2pxmro6v -->|"uses"| ga_fqizlnocbnun
  ga_hbmz2pxmro6v -->|"uses"| ga_r2abnv7nn7ev
```
