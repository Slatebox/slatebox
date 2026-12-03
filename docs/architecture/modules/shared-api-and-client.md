<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Shared API and Client modules

# Shared API and Client: modules

Common data models and client-side API helpers shared by accounts, boards, billing and integrations.

[Open the live slate](https://app.slatebox.com/canvas/83e4f3037c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_snuuxnnphijt["Shared API and Client"]
    ga_65eirssqxsim["Common data models<br>Shared data definitions across product areas"]
    ga_bxfdsgqswzwr("Education<br>Shared education methods")
    ga_dahqy45yqhlg["Client-side API helpers<br>Client API calls and state"]
    ga_jmnonce5pwpv("Security<br>Shared security panel logic")
    ga_l3cynyetfsbj("Infographics<br>Infographic compilation and models")
    ga_qplxvxveb2u2("Learn<br>Shared learning check logic")
    ga_y7xiikrvnr6h["Vendor icons<br>External vendor icon information"]
  end
  ga_dahqy45yqhlg -->|"uses"| ga_65eirssqxsim

  ga_bxfdsgqswzwr ~~~ ga_jmnonce5pwpv
  ga_l3cynyetfsbj ~~~ ga_qplxvxveb2u2
```
