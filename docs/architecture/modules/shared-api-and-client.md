<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Shared API and Client modules

# Shared API and Client: modules

Common data models and client-side API helpers shared by accounts, boards, billing and integrations.

[Open the live slate](https://app.slatebox.com/canvas/83e4f3037c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_snuuxnnphijt["Shared API and Client"]
    ga_65eirssqxsim["Shared Data Models<br>Shared types and service definitions"]
    ga_bxfdsgqswzwr("Education<br>Education entitlements and methods")
    ga_dahqy45yqhlg["Client API Helpers<br>Browser API calls and client state"]
    ga_jmnonce5pwpv("Security<br>Shared security panel logic")
    ga_l3cynyetfsbj("Infographics<br>Infographic compilation and data model")
    ga_qplxvxveb2u2("Learn<br>Learning checks and keyboard helpers")
    ga_y7xiikrvnr6h["Vendor icons<br>Vendor icon information and metadata"]
  end
  ga_dahqy45yqhlg -->|"uses"| ga_65eirssqxsim

  ga_bxfdsgqswzwr ~~~ ga_jmnonce5pwpv
  ga_l3cynyetfsbj ~~~ ga_qplxvxveb2u2
```
