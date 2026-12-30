<!-- Kept by Slatebox (Living architecture) from the slates of "Slatebox platform". Change the code or the slates, not this file: the next update replaces it. -->

Up: [Application server](../components/application-server.md)

Path: [Slatebox platform](../README.md) › [Containers](../containers.md) › [Application server](../components/application-server.md) › Agents and usage modules

# Agents and usage: modules

Orchestrates model providers, prompt bindings, custom agents, and assistant-driven board automation.

[Open the live slate](https://app.slatebox.com/canvas/39fd3649b8): click through, drill in and change it on the canvas.

```mermaid
flowchart LR
  subgraph ga_ysit6d54v47z["Agents and usage"]
    ga_iasgbg5mblsc["Agent settings and connections<br>Handles setting adjustments and connection…"]
    ga_ncormwxwdtem["Agent reach<br>Tracks assistant reach and usage metrics"]
    ga_p75pou3bumc4["Agent control<br>Integrates external agent model providers"]
    ga_tqwiii56sath["Agents<br>Orchestrates background tasks and…"]
  end
  ga_iasgbg5mblsc <-->|"uses"| ga_p75pou3bumc4
  ga_ncormwxwdtem -->|"uses"| ga_iasgbg5mblsc
  ga_ncormwxwdtem -->|"uses"| ga_p75pou3bumc4
  ga_tqwiii56sath -->|"uses"| ga_iasgbg5mblsc
  ga_tqwiii56sath -->|"uses"| ga_p75pou3bumc4
```

As of Slatebox/slatebox @ aac3fe0.

Agents and usage: Orchestrates model providers, prompt bindings, custom agents, and assistant-driven board automation. Each box is one area of its code, with what it holds, and links to its folder on GitHub.

Icons from Noun Project (public domain): Cloud by Khulqi Rosyid, Lightning Bolt by Robin Locksley, hierarchy by Stephen Copinger.
