<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [App server](../components/app-server.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [App server](../components/app-server.md) › Shared API Code modules

# Shared API Code: modules

Provides shared API models, security views, and vendor icons used across the app.

[Open the live slate](https://app.slatebox.com/canvas/a999d0563f): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_kj56getsdg75["Shared API Code"]
    ga_4lsv3a4i6yjm["Shared API models<br>Shared agent and AI collections"]
    ga_4m6aodg7bli6["Security<br>Security model, sources, templates, views"]
    ga_e24qvwjqw246("Business membership<br>Business membership definitions")
    ga_js5w5vdeue2e["Billing<br>Pay routes and top-up handling"]
    ga_sxs4zhbxs6zy("Library slates<br>Templates for planning, meetings, tracking")
    ga_u5hiadr4ilji["Vendor icons<br>Vendor icon manifest, legend, services"]
    ga_yaenlm5mrcay("Pro catalog<br>Pro plan catalog definitions")
  end
  ga_4lsv3a4i6yjm -->|"uses"| ga_e24qvwjqw246
  ga_4lsv3a4i6yjm -->|"uses"| ga_u5hiadr4ilji
```
