<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Browser Application](../components/browser-application.md)

Path: [Slatebox](../README.md) › [Containers](../containers.md) › [Browser Application](../components/browser-application.md) › Shared API and Client modules

# Shared API and Client: modules

Common data models and client-side API helpers shared by accounts, boards, billing and integrations.

[Open the live slate](https://app.slatebox.com/canvas/83e4f3037c): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_snuuxnnphijt["Shared API and Client"]
    ga_65eirssqxsim["Common data models<br>Shared account, agent, AI, chat definitions"]
    ga_bxfdsgqswzwr("Education entitlements<br>Education entitlement and methods…")
    ga_dahqy45yqhlg["Client API helpers<br>Client API helpers and status collections"]
    ga_jmnonce5pwpv("Security<br>Security panel definition module")
    ga_kh5xtvijujcw["Chat intents<br>Connect, export, facilitation and import…"]
    ga_l3cynyetfsbj("Infographics<br>Infographic index and theme check")
    ga_qplxvxveb2u2("Course learning modules<br>Course builder UI, layout and checks")
    ga_y7xiikrvnr6h["Vendor icons<br>Vendor icon information definitions"]
  end
  ga_dahqy45yqhlg -->|"uses"| ga_65eirssqxsim
  ga_dahqy45yqhlg -->|"uses"| ga_kh5xtvijujcw

  ga_bxfdsgqswzwr ~~~ ga_jmnonce5pwpv
  ga_l3cynyetfsbj ~~~ ga_qplxvxveb2u2
```
