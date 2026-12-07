<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox system". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox system](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Shared core API modules

# Shared core API: modules

Provides key shared API structures, including document architectures, diagram specifications, and shared room utilities.

[Open the live slate](https://app.slatebox.com/canvas/525a8b97e1): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_wirjqxm3yp4d["Shared core API"]
    ga_3b3c352hunsm["+6 more folders"]
    ga_3vkvcdr3c2fv[/"Architecture<br>Architecture definitions and diagram…"/]
    ga_4d4ulzty3zd3("Diagram export<br>Exporting diagrams to common formats")
    ga_4syb2jrl3jus["Server shared code<br>Shared backend and authentication tools"]
    ga_ewfqk666y6hf("Mermaid<br>Mermaid diagram integration and layout")
    ga_fi3ldg6wrupa("Library slates<br>Templates for planning and decisions")
    ga_fstsjzz6x52s["Shared code<br>Core shared APIs and agents"]
    ga_h6uejzexwqgt["Security<br>Security configurations and GitHub…"]
    ga_srbpdpflm2cu("Library decks<br>Templates for slide and diagram decks")
    ga_uxo5sjvelimc["Billing<br>Payment processing and billing routes"]
    ga_uyg3mgtadu6c["Vendor icons<br>Icons representing third-party vendor…"]
    ga_xbh37q4jtguq("Rooms<br>Room lifetime, activities, and interactions")
  end
  ga_3b3c352hunsm <-->|"reads and writes / uses"| ga_fstsjzz6x52s
  ga_4d4ulzty3zd3 -->|"uses"| ga_ewfqk666y6hf
  ga_4syb2jrl3jus -->|"reads and writes"| ga_fstsjzz6x52s
  ga_ewfqk666y6hf <-->|"calls / uses"| ga_3vkvcdr3c2fv
  ga_ewfqk666y6hf <-->|"reads and writes / uses"| ga_fstsjzz6x52s
  ga_fi3ldg6wrupa -->|"calls"| ga_3vkvcdr3c2fv
  ga_fstsjzz6x52s -->|"calls"| ga_3vkvcdr3c2fv
  ga_fstsjzz6x52s -->|"uses"| ga_uyg3mgtadu6c
  ga_h6uejzexwqgt -->|"calls"| ga_3vkvcdr3c2fv
  ga_h6uejzexwqgt -->|"uses"| ga_ewfqk666y6hf
  ga_srbpdpflm2cu -->|"calls"| ga_3vkvcdr3c2fv
  ga_xbh37q4jtguq -->|"reads and writes"| ga_fstsjzz6x52s
```

As of Slatebox/slatebox @ fa5ca14.

Shared core API: Provides key shared API structures, including document architectures, diagram specifications, and shared room utilities. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

6 smaller folders are shown together as one box.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Package by zahrotul fuadah, Server by YOSHA, Speedometer by Rizalwale, code by BlockSurvey, hierarchy by Stephen Copinger.
